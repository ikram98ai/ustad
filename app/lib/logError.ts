// One line of JSON for each error, so that a log can be searched by place.
// Pass ids in `details`, never names, emails or what people wrote.
export function logError(
  where: string,
  error: unknown,
  details: Record<string, string | undefined> = {}
) {
  const { name, message: full, stack: fullStack } =
    error instanceof Error ? error : new Error(String(error));
  // For broken JSON, the message quotes what somebody sent.
  const quotes = name === "SyntaxError" && full.includes("JSON");
  const message = quotes ? "Invalid JSON" : full;
  const stack = quotes ? fullStack?.replace(full, message) : fullStack;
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
