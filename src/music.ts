import {
  MidiRenderQueue, MusicPlayer, decodeSoundFont, parseMidi, renderMidiToBufferAsync, scheduleMidi,
  webAudioSampleDecoder, type RenderedMidi,
} from '@datamoc/mwg/audio';
import { getBinary, loadBinary } from '@datamoc/mwg/assets';

import { MUSIC_TRACKS, SOUNDFONT_FILE } from './music-catalog.ts';
export { MUSIC_TRACKS } from './music-catalog.ts';

/**
 * secondes restantes avant de préparer le morceau suivant. Le rendu coûte ~1 s par minute de musique et la file
 * attend l'heure morte (jusqu'à 1 s) : 15 s laisse la marge. Préparer plus tôt serait gratuit en latence mais
 * coûterait toute la durée du morceau en PCM tenu en mémoire (14 à 161 Mo mesurés pour les huit morceaux).
 * Si la préparation n'est pas prête à temps, `start` attend sa promesse au lieu de rendre deux fois.
 */
const PREPARE_LEAD_S = 15;

/** un morceau suivant tiré au hasard, rendu à l'avance, avec le départ de ses premières notes */
interface PreparedTrack {
  id: string;
  job: Promise<{ firstNoteTime: number; rendered: RenderedMidi }>;
  abort: () => void;
}

let decodedFont: Promise<ArrayBuffer> | null = null;

/**
 * Le SoundFont embarqué est un SoundFont 3 (échantillons Opus) depuis MWG 0.46 : le worker de rendu lit un
 * SoundFont 2, donc il est décodé une fois, par le navigateur. Un SoundFont 2 déjà décodé repasse tel quel.
 */
function decodedSoundFont(): Promise<ArrayBuffer> {
  decodedFont ??= decodeSoundFont(getBinary(SOUNDFONT_FILE), webAudioSampleDecoder()).catch((error: unknown) => {
    decodedFont = null; // un échec ne reste pas en cache : le prochain morceau réessaie
    throw error;
  });
  return decodedFont;
}

/** Tirage au sort : un morceau au hasard, jamais celui qui joue déjà. */
export function drawTrackId(except = '', rng: () => number = Math.random): string {
  const candidates = MUSIC_TRACKS.map((track) => track.id).filter((id) => id !== except);
  if (!candidates.length) return except;
  const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(rng() * candidates.length)));
  return candidates[index];
}

/**
 * Enveloppe du grave : attaque rapide, relâchement lent. La pompe suit la
 * grosse caisse sans trembler. Pure : même entrée, même sortie.
 */
export function followBass(previous: number, raw: number): number {
  const target = Math.min(1, Math.max(0, raw));
  return previous + (target - previous) * (target > previous ? 0.5 : 0.08);
}

/** Réverbération synthétisée : bruit décroissant, aucun fichier impulsionnel à embarquer. */
function reverbImpulse(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.floor(rate * 1.6);
  const impulse = context.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.8;
  }
  return impulse;
}

/**
 * Musique de fond : MWG rend le MIDI en PCM (échantillons du SoundFont `microgm-opt`, réduit au build
 * aux seuls instruments de nos huit morceaux ; synthétiseur de MWG pour un instrument absent), puis le
 * morceau se lit avec le `MusicPlayer` de MWG (pause, position, fin de morceau). Le graphe audio (gain,
 * analyseur, compresseur, réverbération) et la suspension du contexte (pause, onglet masqué) sont propres au jeu.
 */
export class BackgroundMusic {
  selected: string = MUSIC_TRACKS[0].id;
  paused = false;
  loading = false;
  error = '';
  context: AudioContext | null = null;
  gain: GainNode | null = null;
  analyser: AnalyserNode | null = null;
  private bassData: Uint8Array<ArrayBuffer> | null = null;
  private bassSmooth = 0;
  /** Même forme que l'ancien lecteur pour le débogage (`#debug`) et l'e2e : défini quand un morceau est prêt. */
  channel: BackgroundMusic | null = null;
  /** 1 une fois le morceau rendu et lancé, 0 avant : prouve qu'un tampon joue. */
  scheduledTotal = 0;
  /** rends lancés (file de préparation ou rendu à la demande) : un morceau consommé préparé ne rend pas deux fois */
  renderCount = 0;
  /** fins de morceau servies par un morceau déjà préparé (MWG 0.50) */
  preparedUsed = 0;
  private enabled = true;
  private player: MusicPlayer | null = null;
  /** un morceau est rendu et chargé dans le lecteur */
  private hasTrack = false;
  private request = 0;
  private disposed = false;
  private activated = false;
  /** annule le rendu en cours : MWG 0.50 arrête le worker au lieu d'ignorer le résultat */
  private renderAbort: (() => void) | null = null;
  /** file d'attente MWG 0.50 : un rendu à la fois, lancé à l'heure morte, un morceau au plus en attente */
  private queue: MidiRenderQueue | null = null;
  private prepared: PreparedTrack | null = null;

  private visibility = () => {
    if (!this.context) return;
    if (document.hidden) void this.context.suspend();
    else if (this.enabled) this.unlock();
  };
  private gesture = () => { this.activated = true; this.unlock(); };

  constructor() {
    window.addEventListener('pointerdown', this.gesture);
    window.addEventListener('keydown', this.gesture);
    document.addEventListener('visibilitychange', this.visibility);
  }

  get isPlaying(): boolean {
    return !!this.player && this.hasTrack && this.player.isPlaying && this.enabled && !document.hidden;
  }

  get duration(): number {
    return this.player?.duration ?? 0;
  }

  /**
   * Énergie des graves 0..1 (grosse caisse) pour faire respirer le halo du
   * bouton au rythme de la musique ; 0 sans morceau audible.
   */
  bassLevel(): number {
    const analyser = this.analyser;
    if (!this.context || !analyser || this.context.state !== 'running' || this.paused || !this.enabled || !this.hasTrack) return 0;
    this.bassData ??= new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(this.bassData);
    let sum = 0;
    const bands = 8; // ~25-200 Hz : la zone de la grosse caisse
    for (let i = 1; i <= bands; i++) sum += this.bassData[i] ?? 0;
    this.bassSmooth = followBass(this.bassSmooth, (sum / (bands * 255)) * 1.6);
    return this.bassSmooth;
  }

  position(): number {
    return this.player?.position() ?? 0;
  }

  seek(pos: number): void {
    if (this.hasTrack) this.player?.seek(pos);
  }

  select(id: string, keepPaused = false): void {
    this.paused = keepPaused;
    this.selected = MUSIC_TRACKS.some((track) => track.id === id) ? id : '';
    // MWG 0.50 : on coupe vraiment le rendu en cours (le worker s'arrête) au lieu d'ignorer son résultat,
    // et la préparation d'un morceau qui n'est plus le suivant est abandonnée plutôt que gardée en mémoire.
    if (this.prepared && this.prepared.id !== this.selected) {
      this.prepared.abort();
      this.prepared = null;
    }
    this.renderAbort?.();
    this.request++;
    this.player?.stop();
    this.hasTrack = false;
    this.channel = null;
    this.loading = false;
    this.error = '';
    this.scheduledTotal = 0;
    this.unlock();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.context && this.gain) {
      this.gain.gain.setTargetAtTime(enabled ? 0.45 : 0, this.context.currentTime, 0.06);
    }
    if (enabled) this.unlock();
    else if (this.context) void this.context.suspend();
  }

  private unlock(): void {
    if (this.disposed || !this.activated || !this.enabled || this.paused || !this.selected || document.hidden) return;
    // Création et reprise dans un geste utilisateur : respecte l'autoplay du navigateur.
    if (!this.context) this.createAudioGraph();
    void this.context!.resume().then(() => {
      if (this.enabled && !this.paused && this.selected && !document.hidden && !this.hasTrack && !this.loading && !this.disposed) void this.start();
    }).catch((error: unknown) => { this.error = String(error); });
  }

  private createAudioGraph(): void {
    const context = new AudioContext();
    this.context = context;
    this.gain = context.createGain();
    this.gain.gain.value = 0.45;
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 2048;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;
    this.gain.connect(this.analyser);
    // Réverb légère pour lier les notes sans fichier supplémentaire.
    const reverb = context.createConvolver();
    reverb.buffer = reverbImpulse(context);
    const wet = context.createGain();
    wet.gain.value = 0.33;
    this.gain.connect(reverb);
    reverb.connect(wet);
    wet.connect(this.analyser);
    this.analyser.connect(compressor);
    compressor.connect(context.destination);
    this.player = new MusicPlayer(context, { destination: this.gain });
    this.player.onEnded.add(() => this.next());
  }

  /** Rend le morceau choisi (sur un worker de MWG, sans figer l'écran) puis le lance. */
  private async start(): Promise<void> {
    const context = this.context!;
    const track = MUSIC_TRACKS.find((candidate) => candidate.id === this.selected);
    if (!track) return;
    const token = ++this.request;
    this.loading = true;
    this.error = '';
    const abort = new AbortController();
    this.renderAbort = () => abort.abort();
    try {
      // Le morceau suivant préparé à l'heure morte (MWG 0.50) est consommé ici : pas de second rendu.
      const prepared = this.prepared?.id === this.selected ? this.prepared : null;
      if (this.prepared && this.prepared !== prepared) {
        this.prepared.abort(); // plus le suivant : on ne garde pas son PCM en mémoire
        this.prepared = null;
      }
      if (prepared) {
        this.prepared = null;
        this.renderAbort = prepared.abort; // select() doit pouvoir annuler ce rendu-là aussi
        this.preparedUsed++; // aucun nouveau rendu ici : le PCM de la file est réutilisé tel quel
      }

      let firstNoteTime: number;
      let rendered: RenderedMidi;
      if (prepared) {
        ({ firstNoteTime, rendered } = await prepared.job);
      } else {
        const midiFile = `music/${track.file}`;
        await loadBinary([midiFile, SOUNDFONT_FILE]);
        const midi = getBinary(midiFile);
        const notes = scheduleMidi(parseMidi(midi));
        // Certains MIDI réservent plusieurs mesures aux réglages des instruments.
        firstNoteTime = notes.find((note) => note.velocity > 0 && note.gain > 0)?.time ?? 0;
        this.renderCount++;
        rendered = await renderMidiToBufferAsync(midi, {
          soundFontBytes: await decodedSoundFont(), missingProgram: 'synth', sampleRate: context.sampleRate,
          signal: abort.signal, // 0.50 : annule le worker au lieu d'attendre un résultat devenu inutile
        });
      }
      if (token !== this.request || this.disposed) return;
      this.player!.load(rendered);
      this.player!.play({ pos: firstNoteTime });
      this.hasTrack = true;
      this.scheduledTotal = 1;
      this.channel = this;
    } catch (error) {
      if (token === this.request) this.error = `Musique indisponible : ${String(error)}`;
    } finally {
      if (token === this.request) {
        this.loading = false;
        this.renderAbort = null;
      }
    }
  }

  togglePause(): void {
    if (!this.selected) { this.select(drawTrackId()); return; }
    this.paused = !this.paused;
    // Suspendre fige AudioContext.currentTime : la position est conservée.
    if (this.paused) { if (this.context) void this.context.suspend(); }
    else this.unlock();
  }

  /** Suivant = tirage au sort : jamais deux fois le même morceau à la suite. */
  next(): void {
    // Si le morceau suivant est déjà rendu à l'heure morte, on prend celui-ci plutôt d'en tirer un autre.
    this.select(this.prepared?.id ?? drawTrackId(this.selected), this.paused);
  }

  update(): void {
    const context = this.context;
    if (!context || !this.hasTrack || this.paused || !this.enabled || document.hidden) return;
    if (context.state !== 'running') return;
    this.player?.update();
    this.prepareNext();
  }

  /**
   * Dès que le morceau courant approche de sa fin, rend le suivant pendant l'heure morte du navigateur
   * (MWG 0.50 : `MidiRenderQueue`, un seul worker, lancé sur `requestIdleCallback`). Le changement se fait
   * alors sans blanc, et le pic de CPU n'a pas lieu sur la transition. Préparer plus tôt coûterait toute la
   * durée du morceau en PCM (14 à 161 Mo mesurés pour nos huit morceaux) : on ne garde que les dernières secondes.
   */
  private prepareNext(): void {
    if (this.disposed || this.prepared || this.loading || !this.hasTrack) return;
    const remaining = this.duration - this.position();
    if (!(remaining > 0 && remaining < PREPARE_LEAD_S)) return;
    const context = this.context;
    const id = drawTrackId(this.selected);
    const track = MUSIC_TRACKS.find((candidate) => candidate.id === id);
    if (!context || !track) return;
    const midiFile = `music/${track.file}`;
    const controller = new AbortController();
    const job = (async () => {
      await loadBinary([midiFile, SOUNDFONT_FILE]);
      const midi = getBinary(midiFile);
      const notes = scheduleMidi(parseMidi(midi));
      // Certains MIDI réservent plusieurs mesures aux réglages des instruments.
      const firstNoteTime = notes.find((note) => note.velocity > 0 && note.gain > 0)?.time ?? 0;
      this.renderCount++; // la file ne rend qu'à l'heure morte, un worker à la fois
      const rendered = await (this.queue ??= new MidiRenderQueue()).prepare(midi, {
        soundFontBytes: await decodedSoundFont(),
        missingProgram: 'synth',
        sampleRate: context.sampleRate,
        signal: controller.signal,
      });
      return { firstNoteTime, rendered };
    })();
    // Une préparation annulée ou échouée ne doit pas casser le morceau suivant : on rendra alors à la demande.
    job.catch(() => { if (this.prepared?.id === id) this.prepared = null; });
    this.prepared = { id, job, abort: () => controller.abort() };
  }

  dispose(): void {
    this.disposed = true;
    this.request++;
    this.renderAbort?.();
    this.renderAbort = null;
    this.prepared?.abort();
    this.prepared = null;
    this.queue?.dispose();
    this.queue = null;
    window.removeEventListener('pointerdown', this.gesture);
    window.removeEventListener('keydown', this.gesture);
    document.removeEventListener('visibilitychange', this.visibility);
    this.player?.stop();
    this.hasTrack = false;
    this.channel = null;
    if (this.context) void this.context.close();
  }
}
