import type { PulseMediaConfirmRequest } from "@evolvaer/contracts";

const extensions = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};

export function mediaKey(account: string, media: Pick<PulseMediaConfirmRequest, "statusId" | "mediaId" | "mime">) {
  return [account, media.statusId, media.mediaId].join("/") + "." + extensions[media.mime];
}
