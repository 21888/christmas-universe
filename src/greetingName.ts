// The recipient travels in the link itself: …/?to=张三
export const WISH = '圣诞节快乐'
export const NAME_LIMIT = 12

/** Anyone can craft a link, so the name is reduced to a short single line of plain text. */
export function cleanName(raw: string | null | undefined) {
  const flat = (raw ?? '')
    .normalize('NFC')
    // Controls, invisible marks and emoji cannot be drawn as gilded lettering.
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\ufe0f\u20e3\ufffd]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const letters = Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(flat), (part) => part.segment)
    : Array.from(flat)
  return letters.slice(0, NAME_LIMIT).join('').trim()
}
export const nameFromLink = () => cleanName(new URLSearchParams(location.search).get('to'))
export function linkFor(name: string) {
  const url = new URL(location.href)
  url.hash = ''
  if (name) url.searchParams.set('to', name)
  else url.searchParams.delete('to')
  return url.href
}
export const titleFor = (name: string) => (name ? `${name}，${WISH}` : '极夜颂歌 · Christmas Universe')
