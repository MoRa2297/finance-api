// The calendar day of the server, written like the date columns: midnight UTC.
export const getToday = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};
