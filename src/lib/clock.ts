import { cache } from "react";

/** One "now" per request, so every component on a page agrees on the time. */
export const requestNow = cache((): Date => new Date());
