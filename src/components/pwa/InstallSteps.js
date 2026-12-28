import { Share, SquarePlus } from "lucide-react";

/** iPhone and iPad have no install button for websites; people add the app from the Share menu. */
export function InstallSteps() {
  return (
    <p className="text-ink-700">
      Tap <Share className="inline size-4 align-text-bottom" aria-hidden /> <strong>Share</strong> in the
      browser, then <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />{" "}
      <strong>Add to Home Screen</strong>.
    </p>
  );
}
