// The video field needs a direct link to a file. These sites give a web page instead.
const SITES = [
  [/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/, 'YouTube'],
  [/(^|\.)vimeo\.com$/, 'Vimeo'],
  [/(^|\.)drive\.google\.com$/, 'Google Drive'],
  [/(^|\.)(tiktok\.com|instagram\.com|facebook\.com|fb\.watch)$/, 'sociala medier'],
];

export function videoSite(url) {
  let host;
  try { host = new URL(String(url).trim()).hostname; } catch (e) { return null; }
  const hit = SITES.find(([re]) => re.test(host));
  return hit ? hit[1] : null;
}
