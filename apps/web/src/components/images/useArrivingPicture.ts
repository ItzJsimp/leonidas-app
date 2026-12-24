import { useState } from "react";

/**
 * Fades a picture in when its run ends on screen. `isNew` counts only when the tile mounts: a tile
 * that opens with an old picture passes false and stays still. The fade waits for the load event,
 * so it never plays on an empty tile. Spread the result on the `img`.
 */
export function useArrivingPicture(isNew: boolean, className: string) {
  const [arrives] = useState(isNew);
  const [settled, setSettled] = useState(false);
  if (!arrives) return { className };
  const settle = () => setSettled(true);
  return {
    className: `${className} transition-[opacity,scale] duration-240 ease-drawer ${settled ? "" : "opacity-0 motion-safe:scale-97"}`,
    onLoad: settle,
    // A picture that cannot load must still show its alt text.
    onError: settle,
  };
}
