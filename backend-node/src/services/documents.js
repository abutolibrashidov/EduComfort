/** Plain-text extraction from uploaded documents, and a simple exam text parser. */
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";
import { badRequest } from "../lib/errors.js";

/** Raw text of a PDF, DOCX or TXT file. */
export async function extractText(buffer, filename) {
  const name = String(filename || "").toLowerCase();
  if (name.endsWith(".pdf")) {
    try {
      return (await pdfParse(buffer)).text;
    } catch {
      throw badRequest("Invalid PDF file");
    }
  }
  if (name.endsWith(".docx")) {
    try {
      return (await mammoth.extractRawText({ buffer })).value;
    } catch {
      throw badRequest("Invalid DOCX file");
    }
  }
  if (name.endsWith(".txt")) return buffer.toString("utf8");
  throw badRequest("Unsupported file format. Please use .pdf, .docx, or .txt");
}

/** Text of each PDF page (1-based order). */
export async function extractPdfPages(buffer) {
  const pages = [];
  await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent();
      let last;
      let text = "";
      for (const item of content.items) {
        text += last === undefined || last === item.transform[5] ? item.str : `\n${item.str}`;
        last = item.transform[5];
      }
      pages.push(text);
      return text;
    },
  });
  return pages;
}

/**
 * Split exam text into questions:
 *   1. What is 2+2?
 *   a) 3
 *   b) 4
 */
export function parseExamText(text) {
  const lines = String(text).split("\n").map((l) => l.trim()).filter(Boolean);
  const questionRe = /^(\d+[.)]|Q\d+[:.]?)\s*(.*)/i;
  const optionRe = /^([a-d][.)]|[A-D][0-9.)]?)\s*(.*)/i;
  const questions = [];
  let current = null;
  let options = [];

  const flush = () => {
    if (current) {
      questions.push({
        question_text: current,
        options,
        correct_answer: null,
        question_type: options.length ? "multiple_choice" : "short_answer",
      });
    }
  };

  for (const line of lines) {
    const q = line.match(questionRe);
    if (q) {
      flush();
      current = q[2];
      options = [];
      continue;
    }
    const opt = line.match(optionRe);
    if (opt && current) {
      options.push(opt[2]);
      continue;
    }
    if (current) current += " " + line;
  }
  flush();
  return questions;
}
