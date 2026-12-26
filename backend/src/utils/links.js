// A link people will click: only http(s). "example.com/x" becomes https://…;
// anything with another scheme (javascript:, data:) is refused with null.
const cleanLink = (value) => {
  const v = String(value || '').trim();
  if (!v) return '';
  if (v.length > 2048) return null; // also keeps the checks below quick
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null;
  if (/^[\w.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(v)) return `https://${v}`;
  return null;
};

module.exports = { cleanLink };
