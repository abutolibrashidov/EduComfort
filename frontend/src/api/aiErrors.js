// What went wrong with an /ai request, in words the user can act on.
export const aiErrorMessage = (err, t, fallbackKey = "ui.ai.failed") => {
  if (!err?.response) return t("ui.ai.errOffline");
  const { status } = err.response;
  if (status === 429) return t("ui.ai.tooMany");
  if (status === 503) return t("ui.ai.errBusy");
  return t(fallbackKey);
};
