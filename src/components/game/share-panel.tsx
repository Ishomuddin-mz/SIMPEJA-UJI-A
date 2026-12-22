"use client";

import { Copy, MessageCircle, Share2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { encode } from "uqr";
import { Modal } from "@/components/modal";
import { useGame } from "@/game/store";

/**
 * Build invitations from the exact origin where the room was created.
 * Using the configured production URL can send players to a different
 * deployment (or database), where the room code does not exist.
 */
function inviteLink(code: string, isPublic: boolean): string {
  const url = new URL("/", window.location.origin);
  if (!isPublic) url.searchParams.set("ruang", code.trim().toUpperCase());
  return url.toString();
}

function QrCode({ text, className }: { text: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(text, { border: 2 });
    const path = data.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")).join("")).join("");
    return { size, path };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Kode QR menuju permainan" className={className} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#16233b" />
    </svg>
  );
}

/** Link, QR code and share buttons for one room. */
export function SharePanel({ code, isPublic }: { code: string; isPublic: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const link = inviteLink(code, isPublic);
  const text = isPublic ? "Ayo main SIMPECA bareng!" : `Ayo main SIMPECA bareng! Kode ruang: ${code}`;

  async function copy() {
    field.current?.select();
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Clipboard access needs https; the old command still works on school networks.
      document.execCommand("copy");
    }
    setCopied(true);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <QrCode text={link} className="mx-auto w-44 shrink-0 rounded-xl border-2 border-line short:w-36" />
      <div className="min-w-0 grow basis-56">
        {"locked" in document.documentElement.dataset ? (
          <p className="rounded-xl bg-sun/35 px-3 py-2 font-bold">Game ini belum diterbitkan, jadi tautannya belum bisa dibuka orang lain.</p>
        ) : (
          <p>Pindai kode QR atau bagikan tautannya. Semua yang masuk bermain di pulau yang sama.</p>
        )}
        {!isPublic && (
          <p className="mt-2">
            Kode ruang: <b className="font-display text-3xl font-normal tracking-[0.14em]">{code}</b>
          </p>
        )}
        <div className="mt-3 flex gap-2">
          <input ref={field} readOnly value={link} aria-label="Tautan permainan" className="field min-w-0 text-ink-soft" onFocus={(event) => event.target.select()} />
          <button type="button" className="brick brick-mist shrink-0" onClick={copy}>
            <Copy className="size-5" strokeWidth={2.5} aria-hidden />
            <span aria-live="polite">{copied ? "Tersalin" : "Salin"}</span>
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {"share" in navigator && (
            <button type="button" className="brick brick-sea" onClick={() => void navigator.share({ title: "SIMPECA", text, url: link }).catch(() => undefined)}>
              <Share2 className="size-5" strokeWidth={2.5} aria-hidden />
              Bagikan
            </button>
          )}
          <a className="brick brick-sea" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noreferrer">
            <MessageCircle className="size-5" strokeWidth={2.5} aria-hidden />
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const room = useGame((s) => s.session?.room);
  if (!room) return null;
  return (
    <Modal title="Undang teman" onClose={onClose} width="38rem">
      <SharePanel code={room.code} isPublic={room.isPublic} />
    </Modal>
  );
}
