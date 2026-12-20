// Reading a design brief ("設定稿") the player pastes into the character editor: one or more
// sets, each with a section per unit or building. A section belongs to a key when its heading
// names the key (`rifleman`, 對應 rifleman, (rifleman)) or the game's name for it (步槍兵).

export interface SpecSection {
  key: string;
  title: string;
  text: string;
}

export interface SpecSet {
  title: string;
  /** The set's own premise, palette and shared rules (text before its first section). */
  brief: string;
  sections: SpecSection[];
}

export interface ParsedSpec {
  /** Text outside every set: shared constraints, checklists. Sent with every model. */
  common: string;
  sets: SpecSet[];
}

/**
 * Split a brief into sets and sections. `names` maps each key to the game's name for it, so a
 * heading like "#### 步槍兵" also counts. Headings may use any number of #; a top-level "# "
 * heading starts a new set. A brief with no top-level heading is one set.
 */
export function parseSpec(text: string, names: Record<string, string>): ParsedSpec {
  const keys = Object.keys(names);
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const keyOf = (heading: string): string | null => {
    for (const k of keys) {
      const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\`${esc}\`|對應\\s*${esc}\\b|[（(]\\s*${esc}\\s*[)）]`).test(heading)) return k;
    }
    for (const k of keys) if (names[k] && heading.includes(names[k]!)) return k;
    return null;
  };
  const common: string[] = [];
  const sets: SpecSet[] = [];
  let set: SpecSet | null = null;
  let brief: string[] = [];
  let section: { key: string; title: string; lines: string[] } | null = null;
  const closeSection = () => {
    if (section && set) set.sections.push({ key: section.key, title: section.title, text: section.lines.join('\n').trim() });
    section = null;
  };
  const closeSet = () => {
    closeSection();
    if (set) {
      set.brief = brief.join('\n').trim();
      if (set.sections.length) sets.push(set);
      else common.push(`# ${set.title}`, set.brief);
    }
    set = null;
    brief = [];
  };
  for (const line of lines) {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1]!.length;
      const title = h[2]!.trim();
      const key = keyOf(title);
      if (level === 1 && !key) {
        closeSet();
        set = { title, brief: '', sections: [] };
        continue;
      }
      if (key) {
        closeSection();
        set ??= { title: '設定稿', brief: '', sections: [] };
        section = { key, title, lines: [] };
        continue;
      }
      // Any other heading ends the section; text under it is shared (before sections: the set's brief).
      closeSection();
      if (set && !set.sections.length) brief.push(line);
      else common.push(line);
      continue;
    }
    if (section) section.lines.push(line);
    else if (set && !set.sections.length) brief.push(line);
    else common.push(line);
  }
  closeSet();
  return { common: common.join('\n').replace(/\n{3,}/g, '\n\n').trim(), sets };
}
