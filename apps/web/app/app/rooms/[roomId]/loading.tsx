import { PlayLoading } from "@/components/play/loading";
import { playFirst } from "@/lib/program-flags";
import { RoomLoadingState } from "@/components/room/room-loading-state";

export default function RoomLoading() {
  return playFirst() ? <PlayLoading /> : <RoomLoadingState />;
}
