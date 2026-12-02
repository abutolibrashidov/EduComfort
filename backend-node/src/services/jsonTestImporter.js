/** Import a standardized JSON test file (sections → questions) as a draft exam. */
import { insert, insertMany, transaction } from "../db/index.js";

const j = (v) => JSON.stringify(v);
const optionText = (opt) => (opt && typeof opt === "object" ? opt.value || opt.text || opt.label || JSON.stringify(opt) : String(opt));

function mapQuestion(qData, sectionName) {
  const type = qData.type;
  const c = qData.content || {};
  const instructions = qData.instructions || "";
  const q = {
    points: Number(qData.marks ?? 1),
    question_text: `[${sectionName}] ${instructions}`,
    requires_teacher_grading: false,
    correct_answer: "See additional details",
    question_type: "short_answer",
  };
  const text = (parts) => `${instructions}\n\n${parts.join("\n")}`;

  switch (type) {
    case "fill-in-blanks-simple": {
      const sentences = c.sentences || [];
      const words = c.providedWords || [];
      const parts = [];
      if (words.length) parts.push(`Word Bank: ${words.join(", ")}`);
      sentences.forEach((s, i) => parts.push(`${i + 1}. ${s.text || ""}`));
      q.question_type = "gap_filling";
      q.question_text = text(parts);
      q.additional_data = j({
        providedWords: words,
        sentences: sentences.map((s) => ({ sentenceId: s.sentenceId, correctAnswers: s.correctAnswers || [], acceptableVariants: s.acceptableVariants || [] })),
        questionType: type,
      });
      if (sentences[0]?.correctAnswers?.length) q.correct_answer = sentences[0].correctAnswers[0];
      break;
    }
    case "rewrite-sentence":
    case "rewrite-negative": {
      const items = c.items || [];
      q.question_text = text(items.map((it, i) => `${i + 1}. ${it.original || ""}`));
      q.additional_data = j({
        items: items.map((it) => ({ itemId: it.itemId, original: it.original, correctAnswer: it.correctAnswer, acceptableVariants: it.acceptableVariants || [] })),
        questionType: type,
      });
      if (items[0]?.correctAnswer) q.correct_answer = items[0].correctAnswer;
      break;
    }
    case "sentence-ordering": {
      const items = c.items || [];
      q.question_type = "ordering";
      q.question_text = text(items.map((it, i) => `${i + 1}. Words: ${(it.words || []).join(" / ")}`));
      q.items_to_order = j(items.map((it) => ({ id: it.id, words: it.words || [] })));
      q.correct_sequence = j(items.map((it) => it.correctSentence || ""));
      q.additional_data = j({ items, questionType: type });
      if (items[0]?.correctSentence) q.correct_answer = items[0].correctSentence;
      break;
    }
    case "error-correction": {
      const sentences = c.sentences || [];
      q.question_text = text(sentences.map((s, i) => `${i + 1}. ${s.sentence || ""}`));
      q.additional_data = j({
        sentences: sentences.map((s) => ({ sentenceId: s.sentenceId, sentence: s.sentence, incorrectPart: s.incorrectPart, correction: s.correction, acceptableVariants: s.acceptableVariants || [] })),
        questionType: type,
      });
      if (sentences[0]?.correction) q.correct_answer = sentences[0].correction;
      break;
    }
    case "multiple-choice-vocabulary": {
      const list = c.questions || [];
      const parts = [];
      list.forEach((item, i) => {
        parts.push(`${i + 1}. ${item.sentence || ""}`);
        parts.push(`   Options: ${(item.options || []).map(optionText).join(", ")}`);
      });
      q.question_type = "multiple_choice";
      q.question_text = text(parts);
      if (list.length) {
        const opts = (list[0].options || []).map(optionText);
        [q.option_a, q.option_b, q.option_c, q.option_d] = [opts[0], opts[1], opts[2], opts[3]];
        q.correct_answer = list[0].correctAnswer || "";
      }
      q.additional_data = j({ questions: list, questionType: type });
      break;
    }
    case "word-bank-fill": {
      const words = c.providedWords || [];
      const body = c.emailText || c.text || "";
      const blanks = c.blanks || [];
      const parts = [];
      if (words.length) parts.push(`Word Bank: ${words.join(", ")}`);
      parts.push("\n" + body);
      q.question_type = "gap_filling";
      q.question_text = text(parts);
      q.additional_data = j({ providedWords: words, emailText: body, blanks, questionType: type });
      if (blanks[0]?.correctAnswers?.length) q.correct_answer = blanks[0].correctAnswers[0];
      break;
    }
    default:
      q.question_text = `${instructions}\n\n${JSON.stringify(c, null, 2)}`;
  }
  return q;
}

export async function importJsonTest(testData, { subjectId, institutionId, createdById, groupId = null }) {
  const m = testData.metadata || {};
  return transaction(async (trx) => {
    const exam = await insert(
      "exams",
      {
        title: m.title || "Imported Test",
        description: `Level: ${m.level ?? "N/A"}, Source: ${m.source ?? "N/A"}`,
        subject_id: subjectId,
        group_id: groupId,
        created_by_id: createdById,
        institution_id: institutionId,
        total_points: Number(m.totalMarks ?? 100),
        duration_minutes: m.estimatedTime ?? 30,
        passing_score: 50,
        auto_grade: true,
        show_answers: true,
        status: "draft",
        is_imported: true,
        custom_data: j({ level: m.level, unit: m.unit, unitName: m.unitName, testType: m.testType, variant: m.variant, source: m.source, testId: testData.testId }),
      },
      trx
    );
    const rows = [];
    let order = 1;
    for (const section of testData.sections || []) {
      for (const qData of section.questions || []) {
        rows.push({ ...mapQuestion(qData, section.sectionName || "Section"), exam_id: exam.id, sequence_order: order++ });
      }
    }
    await insertMany("exam_questions", rows, trx);
    return exam;
  });
}
