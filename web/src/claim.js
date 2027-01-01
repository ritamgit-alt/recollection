export const claim = (e) => {
  const c = Object.fromEntries(e.text.split('\n').map((l) => l.match(/^(What|When|Where|Sure): ?(.*)$/)?.slice(1)).filter(Boolean));
  const What = c.What.replace(/ \(seen recently\)$/, '');
  return { ...c, What, seen: What !== c.What };
};
