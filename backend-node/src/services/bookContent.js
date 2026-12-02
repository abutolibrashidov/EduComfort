/** Structured book content: pages grouped into chapters, with simple exercise detection. */
import mammoth from "mammoth";
import { extractPdfPages, parseExamText } from "./documents.js";

const CHAPTER_RE = /^(UNIT|Chapter|Lesson|Section)\s+(\d+[A-Za-z]?):?\s*(.+?)$/im;

/** Numbered questions on a page, typed by their shape (options, blanks, true/false...). */
export function detectExercises(text, pageNumber) {
  return parseExamText(text)
    .slice(0, 20)
    .map((q, i) => {
      const ex = { exercise_number: String(i + 1), exercise_type: q.question_type, text: q.question_text, correct_answer: null, page_number: pageNumber };
      if (q.options.length) ex.options = Object.fromEntries(q.options.map((o, k) => [String.fromCharCode(65 + k), o]));
      else if (/_{3,}/.test(q.question_text)) ex.exercise_type = "gap_filling";
      else if (/\b(true|false)\b/i.test(q.question_text)) ex.exercise_type = "true_false";
      return ex;
    });
}

function groupChapters(pages) {
  const chapters = [];
  let current = null;
  for (const page of pages) {
    const m = page.text.match(CHAPTER_RE);
    if (m) {
      if (current) chapters.push(current);
      current = { chapter_number: chapters.length + 1, title: m[3].trim(), start_page: page.page_number, pages: [] };
    } else if (!current) {
      // Pages before the first heading form an introduction
      current = { chapter_number: 1, title: "Introduction", start_page: page.page_number, pages: [] };
    }
    current.pages.push({ page_number: page.page_number, content: page.text, exercises: detectExercises(page.text, page.page_number) });
  }
  if (current) chapters.push(current);
  return chapters;
}

/** { total_pages, chapters, full_text, is_scanned } for a PDF or DOCX buffer. */
export async function extractBookContent(buffer, fileType) {
  const type = String(fileType || "").replace(/^\./, "").toLowerCase();
  let pages = [];
  if (type === "pdf") {
    pages = (await extractPdfPages(buffer)).map((text, i) => ({ page_number: i + 1, text }));
  } else if (type === "docx" || type === "doc") {
    // DOCX has no pages: split into ~500 character chunks on paragraph boundaries
    const text = (await mammoth.extractRawText({ buffer })).value;
    let chunk = "";
    for (const para of text.split("\n")) {
      chunk += para + "\n";
      if (chunk.length > 500) {
        pages.push({ page_number: pages.length + 1, text: chunk });
        chunk = "";
      }
    }
    if (chunk.trim()) pages.push({ page_number: pages.length + 1, text: chunk });
  } else {
    throw new Error(`Unsupported file type: .${type}`);
  }
  const fullText = pages.map((p) => `\n--- PAGE ${p.page_number} ---\n${p.text}`).join("");
  const avg = pages.length ? fullText.length / pages.length : 0;
  return {
    total_pages: pages.length,
    chapters: groupChapters(pages),
    full_text: fullText.slice(0, 50000),
    // Fewer than 50 characters per page usually means a scanned book
    is_scanned: type === "pdf" && avg < 50,
  };
}
