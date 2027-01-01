// One line of JSON for each error, so that a log can be searched by place.
// Pass ids in `details`, never names, emails or what people wrote.
export function logError(
  where: string,
  error: unknown,
  details: Record<string, string | undefined> = {}
) {
  const { name, message, stack } =
    error instanceof Error ? error : new Error(String(error));
  console.error(
    JSON.stringify({
      level: "error",
      at: new Date().toISOString(),
      where,
      ...details,
      name,
      message,
      stack,
    })
  );
}
