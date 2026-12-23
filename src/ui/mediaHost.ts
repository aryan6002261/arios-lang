/**
 * mediaHost.ts — Host-side Canvas graphics, Web Audio sound (volume-capped + mute),
 * and interactive Forms rendered inside the Output panel for Arios v18.
 */
import type { CanvasCommand, FormWidgetSpec, SoundCommand } from "../interpreter/types.js";

const NOTE_SEMITONES: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4,
  F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

export function noteToFrequency(note: string): number | null {
  const m = /^([A-Ga-g][#b]?)(-?\d)$/.exec(note.trim());
  if (!m) return null;
  const pitch = m[1][0].toUpperCase() + (m[1][1] ?? "");
  const semi = NOTE_SEMITONES[pitch];
  if (semi === undefined) return null;
  const octave = Number(m[2]);
  const midi = (octave + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class CanvasHost {
  private wrapper: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  reset(): void {
    this.wrapper = null;
    this.canvas = null;
    this.ctx = null;
  }

  handle(cmd: CanvasCommand, outputArea: HTMLElement): void {
    if (cmd.kind === "new") {
      const wrap = document.createElement("div");
      wrap.className = "arios-canvas-card my-2 p-2 rounded border border-secondary-subtle";
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.min(1200, Math.round(cmd.width)));
      canvas.height = Math.max(1, Math.min(900, Math.round(cmd.height)));
      canvas.className = "arios-canvas d-block bg-white rounded";
      const ctx = canvas.getContext("2d");
      wrap.appendChild(canvas);

      const bar = document.createElement("div");
      bar.className = "d-flex justify-content-end mt-1";
      const dl = document.createElement("button");
      dl.type = "button";
      dl.className = "btn btn-outline-light btn-sm py-0 px-2";
      dl.textContent = "Download image";
      dl.addEventListener("click", () => {
        const url = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = url;
        a.download = "arios-canvas.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
      });
      bar.appendChild(dl);
      wrap.appendChild(bar);
      outputArea.appendChild(wrap);
      this.wrapper = wrap;
      this.canvas = canvas;
      this.ctx = ctx;
      return;
    }

    if (!this.canvas || !this.ctx) {
      this.handle({ kind: "new", width: 400, height: 300 }, outputArea);
    }
    const ctx = this.ctx!;
    const canvas = this.canvas!;

    if (cmd.kind === "clear") {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else if (cmd.kind === "fill") {
      ctx.fillStyle = cmd.color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (cmd.kind === "circle") {
      ctx.beginPath();
      ctx.arc(cmd.x - 1, cmd.y - 1, Math.max(0, cmd.radius), 0, Math.PI * 2);
      if (cmd.filled) { ctx.fillStyle = cmd.color; ctx.fill(); }
      else { ctx.strokeStyle = cmd.color; ctx.lineWidth = 2; ctx.stroke(); }
    } else if (cmd.kind === "rect") {
      if (cmd.filled) { ctx.fillStyle = cmd.color; ctx.fillRect(cmd.x - 1, cmd.y - 1, cmd.width, cmd.height); }
      else { ctx.strokeStyle = cmd.color; ctx.lineWidth = 2; ctx.strokeRect(cmd.x - 1, cmd.y - 1, cmd.width, cmd.height); }
    } else if (cmd.kind === "line") {
      ctx.beginPath();
      ctx.moveTo(cmd.x1 - 1, cmd.y1 - 1);
      ctx.lineTo(cmd.x2 - 1, cmd.y2 - 1);
      ctx.strokeStyle = cmd.color;
      ctx.lineWidth = Math.max(1, cmd.width ?? 2);
      ctx.stroke();
    } else if (cmd.kind === "text") {
      ctx.fillStyle = cmd.color;
      ctx.font = `${cmd.size ?? 16}px system-ui, sans-serif`;
      ctx.fillText(cmd.text, cmd.x - 1, cmd.y - 1);
    } else if (cmd.kind === "polygon") {
      if (cmd.points.length === 0) return;
      ctx.beginPath();
      ctx.moveTo(cmd.points[0][0] - 1, cmd.points[0][1] - 1);
      for (let i = 1; i < cmd.points.length; i++) ctx.lineTo(cmd.points[i][0] - 1, cmd.points[i][1] - 1);
      ctx.closePath();
      if (cmd.filled) { ctx.fillStyle = cmd.color; ctx.fill(); }
      else { ctx.strokeStyle = cmd.color; ctx.lineWidth = 2; ctx.stroke(); }
    } else if (cmd.kind === "image") {
      const rows = cmd.grid.length;
      const cols = Math.max(1, ...cmd.grid.map((r) => r.length));
      const cw = canvas.width / cols;
      const ch = canvas.height / Math.max(1, rows);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cmd.grid[r].length; c++) {
          const cell = cmd.grid[r][c];
          if (typeof cell === "string") ctx.fillStyle = cell;
          else {
            const g = Math.max(0, Math.min(255, Math.round(cell)));
            ctx.fillStyle = `rgb(${g},${g},${g})`;
          }
          ctx.fillRect(c * cw, r * ch, Math.ceil(cw), Math.ceil(ch));
        }
      }
    }
    void this.wrapper;
  }
}

export class SoundHost {
  private audioCtx: AudioContext | null = null;
  private activeOscillators: OscillatorNode[] = [];
  private muted = false;
  private readonly maxGain = 0.2;

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.stopAll();
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.audioCtx && typeof AudioContext !== "undefined") {
      this.audioCtx = new AudioContext();
    }
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  stopAll(): void {
    for (const osc of this.activeOscillators) {
      try { osc.stop(); osc.disconnect(); } catch { /* ignore */ }
    }
    this.activeOscillators.length = 0;
  }

  private scheduleTone(freq: number, startOffset: number, duration: number): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = Math.max(40, Math.min(4000, freq));
    gain.gain.setValueAtTime(this.maxGain, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + Math.max(0.02, duration));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + Math.max(0.02, duration));
    this.activeOscillators.push(osc);
    osc.onended = () => {
      const idx = this.activeOscillators.indexOf(osc);
      if (idx !== -1) this.activeOscillators.splice(idx, 1);
    };
  }

  handle(cmd: SoundCommand): void {
    if (cmd.kind === "stop") { this.stopAll(); return; }
    if (cmd.kind === "tone") { this.scheduleTone(cmd.freq, 0, cmd.duration); return; }
    if (cmd.kind === "note") {
      const f = noteToFrequency(cmd.note);
      if (f) this.scheduleTone(f, 0, cmd.duration);
      return;
    }
    if (cmd.kind === "notes") {
      const beatSec = 60 / Math.max(30, Math.min(300, cmd.tempo ?? 120));
      cmd.notes.forEach((n, i) => {
        const f = noteToFrequency(n);
        if (f) this.scheduleTone(f, i * beatSec, beatSec * 0.9);
      });
    }
  }
}

export class FormHost {
  private container: HTMLDivElement | null = null;

  reset(): void {
    this.container = null;
  }

  clear(): void {
    if (this.container) this.container.replaceChildren();
  }

  addWidget(
    spec: FormWidgetSpec,
    outputArea: HTMLElement,
    onButtonClick: (id: number) => void,
    onValueChange: (varName: string, value: string | number | boolean) => void,
  ): void {
    if (!this.container) {
      const div = document.createElement("div");
      div.className = "arios-form-panel mt-2 p-2 rounded border border-secondary-subtle d-flex flex-wrap gap-2 align-items-center";
      outputArea.appendChild(div);
      this.container = div;
    }
    const c = this.container;
    if (spec.kind === "label") {
      const sp = document.createElement("span");
      sp.className = "text-white small";
      sp.textContent = spec.label;
      c.appendChild(sp);
    } else if (spec.kind === "button") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-info btn-sm";
      btn.textContent = spec.label;
      btn.addEventListener("click", () => onButtonClick(spec.handlerId ?? 0));
      c.appendChild(btn);
    } else if (spec.kind === "textbox") {
      const lbl = document.createElement("label");
      lbl.className = "d-inline-flex align-items-center gap-1 small text-light";
      lbl.textContent = spec.label;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "form-control form-control-sm arios-form-input";
      inp.addEventListener("input", () => onValueChange(spec.varName ?? "", inp.value));
      lbl.appendChild(inp);
      c.appendChild(lbl);
    } else if (spec.kind === "slider") {
      const lbl = document.createElement("label");
      lbl.className = "d-inline-flex align-items-center gap-1 small text-light";
      lbl.textContent = spec.label;
      const inp = document.createElement("input");
      inp.type = "range";
      inp.min = String(spec.min ?? 1);
      inp.max = String(spec.max ?? 10);
      inp.value = String(spec.min ?? 1);
      inp.addEventListener("input", () => onValueChange(spec.varName ?? "", Number(inp.value)));
      lbl.appendChild(inp);
      c.appendChild(lbl);
    } else if (spec.kind === "checkbox") {
      const lbl = document.createElement("label");
      lbl.className = "d-inline-flex align-items-center gap-1 small text-light";
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.className = "form-check-input";
      inp.addEventListener("change", () => onValueChange(spec.varName ?? "", inp.checked ? 1 : 0));
      lbl.appendChild(inp);
      lbl.appendChild(document.createTextNode(spec.label));
      c.appendChild(lbl);
    } else if (spec.kind === "dropdown") {
      const lbl = document.createElement("label");
      lbl.className = "d-inline-flex align-items-center gap-1 small text-light";
      lbl.textContent = spec.label;
      const sel = document.createElement("select");
      sel.className = "form-select form-select-sm arios-form-input";
      for (const opt of spec.options ?? []) {
        const o = document.createElement("option");
        o.value = opt;
        o.textContent = opt;
        sel.appendChild(o);
      }
      sel.addEventListener("change", () => onValueChange(spec.varName ?? "", sel.value));
      lbl.appendChild(sel);
      c.appendChild(lbl);
    }
  }
}
