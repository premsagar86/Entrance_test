export interface ParsedQuestion {
  text: string;
  options: string[];
  correctOption: number | null;
  explanation: string | null;
  /** 0..1. Low values are flagged for the admin during review. */
  confidence: number;
}

const QUESTION = /^\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,3})\s*[.):\-]\s*(\S.*)$/i;
const OPTION = /^\s*\(?([A-Fa-f])\s*[.)]\s*(\S.*)$/;
const ANSWER = /^\s*(?:Ans(?:wer)?|Correct(?:\s+Answer)?|Key)\s*[:\-]?\s*\(?([A-Fa-f])\)?\s*(?:[.)].*)?$/i;
const EXPLANATION = /^\s*(?:Explanation|Solution|Reason)\s*[:\-]\s*(.*)$/i;
const DIRECTION_HEADER = /^\s*(?:Directions?\s*[:\-]\s*(.*)|Q\.?\s*\(\s*(\d{1,3})\s*[-–—to]+\s*(\d{1,3})\s*\)\s*(.*))$/i;
const INLINE_RANGE = /^\s*Q\.?\s*\(\s*(\d{1,3})\s*[-–—to]+\s*(\d{1,3})\s*\)\s*(.*)$/i;
const ANSWER_KEY_HEADING = /^\s*(?:ANSWER\s+KEY|ANSWERS)\s*$/i;
const IGNORE_HEADER = /^\s*(?:APTITUDE\s+PRACTICE\s+TEST|PRACTICE\s+TEST|\d+\s+Multiple[- ]Choice\s+Questions|Name\s*:|Instructions?\s*:|Answer\s+key\s+note\s*:)/i;
const UNNUMBERED_STEM_START = /^\s*(?:Statements?\s*[:\-]|What\s|Which\s|How\s|When\s|Where\s|Who\s|Why\s|Find\s|Choose\s|Complete\s|Calculate\s|Determine\s|Solve\s|Evaluate\s|[A-Z]\s*[*&@$%]\s*[A-Z])/i;

export const MAX_QUESTIONS = 200;
const MAX_TEXT = 4000;
const MAX_OPTION = 500;

type Field = "text" | "option" | "explanation";

interface OptionMarker {
  index: number;
  end: number;
  code: number; // 0 for A..5 for F
}

function cleanSpacing(s: string): string {
  return s
    .replace(/\u00A0/g, " ")
    .replace(/([^\s])(Conclusions?\s*:)/gi, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extracts a trailing `ANSWER KEY` block (tables or numbered letter lists) if present. */
function splitAnswerKey(lines: string[]): { bodyLines: string[]; keyMap: Map<number, number> } {
  const keyMap = new Map<number, number>();
  const idx = lines.findIndex((l) => ANSWER_KEY_HEADING.test(l.trim()));
  if (idx === -1) return { bodyLines: lines, keyMap };

  let pendingNum: number | null = null;
  for (let i = idx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || /^(?:Question|Answer|Answer\s+key\s+note)/i.test(line) || /^[-|\s]+$/.test(line)) continue;
    // Table cells: `| 1 | C | 2 | C |` or `1. C` / `1) C` / `1 - C` / `1  C`
    const tablePairs = [...line.matchAll(/\|\s*(\d{1,3})\s*\|\s*\(?([A-Fa-f])\)?\s*(?=\|)/g)];
    if (tablePairs.length > 0) {
      pendingNum = null;
      for (const m of tablePairs) keyMap.set(Number(m[1]), m[2].toUpperCase().charCodeAt(0) - 65);
      continue;
    }

    const rowPairs = [...line.matchAll(/(?:^|[\s,;])(?:Q\.?\s*)?(\d{1,3})(?:\s*[.):\-]\s*|\s+)\(?([A-Fa-f])\)?(?=\s|$|[,;])/gi)];
    if (rowPairs.length > 0 && !/note\s*:/i.test(line)) {
      pendingNum = null;
      for (const m of rowPairs) keyMap.set(Number(m[1]), m[2].toUpperCase().charCodeAt(0) - 65);
      continue;
    }

    // Mammoth DOCX table cells extracted one cell per line (`1` then `C`)
    if (/^\d{1,3}$/.test(line)) {
      pendingNum = Number(line);
    } else if (pendingNum !== null && /^\(?([A-Fa-f])\)?$/.test(line)) {
      keyMap.set(pendingNum, line.replace(/[()]/g, "").toUpperCase().charCodeAt(0) - 65);
      pendingNum = null;
    } else {
      pendingNum = null;
    }
  }

  return { bodyLines: lines.slice(0, idx), keyMap };
}

/** Finds valid ascending option markers (`A..F` with `.` or `)`, or `a..f` with `)`). */
function findOptionRun(line: string, expectedStartCode = 0): { stem: string; options: string[] } | null {
  const scanStyle = (re: RegExp, allowUpperAtStart: boolean): { stem: string; options: string[] } | null => {
    const markers: OptionMarker[] = [];
    for (const m of line.matchAll(re)) {
      const full = m[0];
      const letter = m[1];
      const idx = (m.index ?? 0) + full.indexOf(letter);
      const end = (m.index ?? 0) + full.length;
      markers.push({ index: idx, end, code: letter.toUpperCase().charCodeAt(0) - 65 });
    }
    if (markers.length < 2) return null;

    let bestChain: OptionMarker[] | null = null;
    for (let i = 0; i < markers.length; i++) {
      if (markers[i].code !== expectedStartCode) continue;
      // Avoid splitting mid-sentence prose on lowercase `a)` unless preceded by punctuation/space/uppercase or at start.
      if (!allowUpperAtStart && markers[i].index > 0) {
        const prev = line[markers[i].index - 1];
        if (/[a-z]/.test(prev)) continue;
      }

      const chain: OptionMarker[] = [markers[i]];
      let nextCode = expectedStartCode + 1;
      for (let j = i + 1; j < markers.length; j++) {
        const cand = markers[j];
        if (cand.code === nextCode) {
          // Ensure non-empty option text between markers
          const between = line.slice(chain[chain.length - 1].end, cand.index).trim();
          if (!between) continue;
          chain.push(cand);
          nextCode++;
        } else if (cand.code === nextCode - 1 && chain.length >= 4 && nextCode >= 4) {
          // Handle occasional typo like two `e)` options at the end of a 5-option line.
          const between = line.slice(chain[chain.length - 1].end, cand.index).trim();
          if (between) chain.push(cand);
        }
      }

      if (chain.length < 2) continue;
      // Verify last option has non-empty content too.
      if (!line.slice(chain[chain.length - 1].end).trim()) continue;
      // When embedded after non-whitespace on a line starting at A/a, require >=3 options unless clearly spaced.
      if (expectedStartCode === 0 && markers[i].index > 0 && chain.length === 2) {
        const prev = line[markers[i].index - 1];
        if (!/[\s?:.]/.test(prev)) continue;
      }

      // Prefer longer chain; on tie, prefer later chain (e.g. `Conclusions: a)... b)...` followed by `a)..e)`).
      if (!bestChain || chain.length >= bestChain.length) {
        bestChain = chain;
      }
    }

    if (!bestChain) return null;
    const stem = line.slice(0, bestChain[0].index).trim();
    const options = bestChain.map((m, k) => {
      const sliceEnd = k + 1 < bestChain!.length ? bestChain![k + 1].index : line.length;
      return line.slice(m.end, sliceEnd).trim();
    });
    if (options.some((o) => !o)) return null;
    return { stem, options };
  };

  // Prefer uppercase `A.` / `A)` chains first so internal lowercase `a) ... b) ...` conclusions stay in the question stem.
  const upperDot = scanStyle(/([A-F])\.\s*/g, true);
  if (upperDot && (upperDot.options.length >= 3 || (expectedStartCode > 0 && upperDot.options.length >= 2) || /^\s*[A-F]\./.test(line))) {
    return upperDot;
  }
  const upperParen = scanStyle(/\(?([A-F])\)\s*/g, true);
  if (upperParen && upperParen.options.length >= 3) return upperParen;

  const lowerParen = scanStyle(/([a-f])\)\s*/g, false);
  if (lowerParen && (lowerParen.options.length >= 3 || (expectedStartCode > 0 && lowerParen.options.length >= 2))) {
    return lowerParen;
  }

  return upperDot ?? upperParen ?? lowerParen;
}

/** Parses text in standard numbered layout as well as unnumbered/inline exam documents. */
export function parseTemplate(input: string): ParsedQuestion[] {
  const rawLines = input.replace(/\r\n?/g, "\n").split("\n");
  const { bodyLines, keyMap } = splitAnswerKey(rawLines);
  const out: ParsedQuestion[] = [];

  interface Draft {
    text: string;
    options: string[];
    answer: number | null;
    explanation: string;
    numbered: boolean;
    sourceNum: number | null;
  }

  let cur: Draft | null = null;
  let field: Field = "text";
  let direction: { text: string; remaining: number | null; collectingLegend: boolean } | null = null;

  const takeDirectionPrefix = (): string => {
    if (!direction) return "";
    const text = direction.text.trim();
    if (direction.remaining !== null) {
      direction.remaining--;
      if (direction.remaining <= 0) direction = null;
    }
    return text ? `[Direction: ${text}]\n` : "";
  };

  const flush = () => {
    if (!cur) return;
    const text = cleanSpacing(cur.text).slice(0, MAX_TEXT);
    const options = cur.options.map((o) => o.trim().slice(0, MAX_OPTION)).filter(Boolean);
    if (text && options.length >= 2) {
      const prefix = takeDirectionPrefix();
      const fullText = `${prefix}${text}`.slice(0, MAX_TEXT);
      const keyValid = cur.answer !== null && cur.answer < options.length;
      out.push({
        text: fullText,
        options: options.slice(0, 6),
        correctOption: keyValid ? cur.answer : null,
        explanation: cur.explanation.trim() ? cur.explanation.trim().slice(0, MAX_TEXT) : null,
        confidence: keyValid ? 0.95 : 0.7,
      });
      // Stash sourceNum temporarily via parallel array if needed; map below uses index matching.
      sourceNums.push(cur.sourceNum);
    } else if (text && cur.numbered) {
      // Looks like an explicit numbered question whose options were not recognised: keep it flagged.
      out.push({ text, options: ["", ""], correctOption: null, explanation: null, confidence: 0.2 });
      sourceNums.push(cur.sourceNum);
    }
    cur = null;
  };

  const sourceNums: (number | null)[] = [];

  for (const raw of bodyLines) {
    const line = raw.replace(/\u00A0/g, " ").trim();
    if (!line || IGNORE_HEADER.test(line)) continue;

    // 1. Direction / shared legend headers (`Direction: Q(1 - 5)...` or `Q(13-17)`).
    const dirMatch = DIRECTION_HEADER.exec(line);
    if (dirMatch) {
      flush();
      const rangeBody = dirMatch[1] ?? "";
      const inlineRange = dirMatch[2] ? null : INLINE_RANGE.exec(rangeBody);
      let startN = dirMatch[2] ? Number(dirMatch[2]) : inlineRange ? Number(inlineRange[1]) : null;
      let endN = dirMatch[3] ? Number(dirMatch[3]) : inlineRange ? Number(inlineRange[2]) : null;
      let body = dirMatch[2] ? dirMatch[4] ?? "" : inlineRange ? inlineRange[3] ?? "" : rangeBody;
      if (startN !== null && endN !== null && endN < startN) {
        startN = null;
        endN = null;
      }
      body = body.trim();
      direction = {
        text: body,
        remaining: startN !== null && endN !== null ? endN - startN + 1 : null,
        collectingLegend: body.length === 0,
      };
      continue;
    }

    // Check answer / explanation lines on active draft
    const ans = ANSWER.exec(line);
    if (cur && ans) {
      cur.answer = ans[1].toUpperCase().charCodeAt(0) - 65;
      field = "text";
      continue;
    }
    const exp = EXPLANATION.exec(line);
    if (cur && exp) {
      cur.explanation = exp[1];
      field = "explanation";
      continue;
    }

    // 2. Inline options starting at `A.` or continuing (`C. ... D. ...`) on the same line.
    if (cur && cur.options.length < 6) {
      const contRun = findOptionRun(line, cur.options.length);
      if (contRun && !contRun.stem) {
        cur.options.push(...contRun.options);
        field = "option";
        continue;
      }
    }

    // 3. Single standard option line (`A) ...`, `B. ...`)
    const opt = OPTION.exec(line);
    if (cur && opt && (!UNNUMBERED_STEM_START.test(line) || line[1] === ")" || line[1] === ".")) {
      // Guard against coded inequality stems like `A*B...` (already false for `.`/`)`) or `A.` inside `cur` options.
      cur.options.push(opt[2]);
      field = "option";
      continue;
    }

    // 4. Numbered question (`1. ...`, `Q2) ...`)
    const q = QUESTION.exec(line);
    if (q) {
      // Avoid confusing `1.A&E 2.C&E` or Roman `I. ...` (not matched by \d+) when inside Conclusions before options!
      const isConclusionList = cur && cur.options.length === 0 && /Conclusions?\s*[:\-–]?\s*$/i.test(cur.text);
      if (!isConclusionList) {
        flush();
        if (out.length >= MAX_QUESTIONS) break;
        if (direction) direction.collectingLegend = false;
        const inlineInQ = findOptionRun(q[2], 0);
        if (inlineInQ && inlineInQ.stem) {
          cur = {
            text: inlineInQ.stem,
            options: inlineInQ.options,
            answer: null,
            explanation: "",
            numbered: true,
            sourceNum: Number(q[1]),
          };
          field = "option";
        } else {
          cur = { text: q[2], options: [], answer: null, explanation: "", numbered: true, sourceNum: Number(q[1]) };
          field = "text";
        }
        continue;
      }
    }

    // 5. Inline question + options all on one line (Infosys-style unnumbered MCQs)
    const inlineRun = findOptionRun(line, 0);
    if (inlineRun && inlineRun.stem) {
      flush();
      if (out.length >= MAX_QUESTIONS) break;
      if (direction) direction.collectingLegend = false;
      cur = {
        text: inlineRun.stem,
        options: inlineRun.options,
        answer: null,
        explanation: "",
        numbered: false,
        sourceNum: null,
      };
      field = "option";
      continue;
    }

    // 6. Multi-line Direction legend (`Q(13-17)` followed by `P & Q – ...` on next line)
    if (!cur && direction?.collectingLegend) {
      direction.text = direction.text ? `${direction.text} ${line}` : line;
      direction.collectingLegend = false;
      continue;
    }

    // 7. Start of a multi-line unnumbered question (e.g. `Statement: R <= P <= Q...` before `Conclusions:` and `A..E`)
    const looksLikeNewStem =
      (!cur || cur.options.length >= 2) &&
      (UNNUMBERED_STEM_START.test(line) || (cur !== null && cur.options.length >= 2 && /\?\s*$/.test(line)));
    if (looksLikeNewStem) {
      flush();
      if (out.length >= MAX_QUESTIONS) break;
      if (direction) direction.collectingLegend = false;
      cur = { text: line, options: [], answer: null, explanation: "", numbered: false, sourceNum: null };
      field = "text";
      continue;
    }

    // 8. Wrapped continuation line on current draft
    if (cur) {
      if (field === "option" && cur.options.length) cur.options[cur.options.length - 1] += ` ${line}`;
      else if (field === "explanation") cur.explanation += ` ${line}`;
      else cur.text += `\n${line}`;
    }
  }

  flush();

  // Apply trailing `ANSWER KEY` table answers when question numbers match cleanly.
  if (keyMap.size > 0 && out.length > 0) {
    const numberedIndices = sourceNums
      .map((n, idx) => ({ n, idx }))
      .filter((x): x is { n: number; idx: number } => x.n !== null);

    if (numberedIndices.length > 0 && numberedIndices.every((x) => x.n >= 1)) {
      for (const { n, idx } of numberedIndices) {
        const ansOpt = keyMap.get(n);
        if (ansOpt !== undefined && out[idx].correctOption === null && ansOpt < out[idx].options.length) {
          out[idx].correctOption = ansOpt;
          out[idx].confidence = 0.95;
        }
      }
    } else {
      for (let i = 0; i < out.length; i++) {
        const ansOpt = keyMap.get(i + 1);
        if (ansOpt !== undefined && out[i].correctOption === null && ansOpt < out[i].options.length) {
          out[i].correctOption = ansOpt;
          out[i].confidence = 0.95;
        }
      }
    }
  }

  return out.slice(0, MAX_QUESTIONS);
}
