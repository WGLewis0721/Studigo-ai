"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWardrobe } from "@/components/rewards/wardrobe-provider";
import { RoomGem } from "./room-gem";

export function RoomRail({ rooms }: { rooms: Array<{ id: string; title: string }> }) {
  const pathname = usePathname();
  const { wardrobe } = useWardrobe();
  const inCloset = pathname === "/app/closet";

  return (
    <nav className="railScroll" aria-label="Study rooms">
      <Link
        className={`railItem ${pathname === "/app" ? "active" : ""}`}
        href="/app"
        aria-current={pathname === "/app" ? "page" : undefined}
        aria-label="All rooms"
        title="All rooms"
      >
        <svg className="modeGlyph" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <rect x="3" y="3" width="6" height="6" rx="1.8" />
          <rect x="11" y="3" width="6" height="6" rx="1.8" />
          <rect x="3" y="11" width="6" height="6" rx="1.8" />
          <rect x="11" y="11" width="6" height="6" rx="1.8" />
        </svg>
        <span className="railText">All rooms</span>
      </Link>
      {wardrobe && (
        <Link className={`railItem ${inCloset ? "active" : ""}`} href="/app/closet" aria-current={inCloset ? "page" : undefined} aria-label="Studigo's closet" title="Studigo's closet">
          <svg className="modeGlyph" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 5.6a2 2 0 1 1 2 2v1.6" />
            <path d="M10 9.2 2.9 13.6c-.9.6-.5 1.9.5 1.9h13.2c1 0 1.4-1.3.5-1.9Z" />
          </svg>
          <span className="railText railLong">Studigo&apos;s closet</span>
          <span className="railText railShort">Closet</span>
        </Link>
      )}

      <span className="railLabel">STUDY ROOMS</span>

      {rooms.length === 0 && <p className="railEmpty">No rooms yet.</p>}

      <div className="roomList">
        {rooms.map((room) => {
          const selected = pathname.startsWith(`/app/rooms/${room.id}`);
          return (
            <Link
              key={room.id}
              className={`roomLink ${selected ? "selected" : ""}`}
              href={`/app/rooms/${room.id}`}
              aria-current={selected ? "page" : undefined}
              aria-label={room.title}
              title={room.title}
            >
              <RoomGem roomId={room.id} />
              <span className="roomLinkTitle">{room.title}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
