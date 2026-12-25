/** Bound startup-critical work so a stalled network request cannot hang the UI forever. */
export async function withTimeout<T>(
  promise: PromiseLike<T>,
  milliseconds: number,
  label = "The request",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out. Check your internet connection and try again.`));
    }, milliseconds);
  });

  try {
    return await Promise.race([Promise.resolve(promise), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function readableError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
