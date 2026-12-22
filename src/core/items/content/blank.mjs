// The one blank-body rule: a body that is empty or only whitespace (a BOM counts) is refused unless the
// caller opts out, so a failed pipeline or an unset variable can never silently wipe or drop the facts.
import { CODES, docketError } from "../../errors.mjs";

export const isBlankBody = (body) => body.trim() === "";

export function assertBodyNotBlank(body, allowEmptyBody) {
  if (allowEmptyBody || !isBlankBody(body)) return;
  throw docketError(
    CODES.INVALID,
    "body is empty or only whitespace; nothing was written (pass --allow-empty-body, or allowEmptyBody in the library, if that is intended)",
    { field: "body" },
  );
}
