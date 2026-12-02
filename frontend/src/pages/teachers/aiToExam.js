import axiosClient from '../../api/axiosClient';

const LETTERS = ['A', 'B', 'C', 'D'];

/** One generated item as an exam question (multiple choice keeps the A–D letter of the right option). */
export function toExamQuestion(item, index) {
    const base = { question_text: item.question, sequence_order: index + 1, points: 1, explanation: item.explanation || null };
    const options = (item.options || []).slice(0, 4);
    if (options.length >= 2) {
        const right = options.findIndex((o) => String(o).trim().toLowerCase() === String(item.answer).trim().toLowerCase());
        return {
            ...base,
            question_type: 'multiple_choice',
            option_a: options[0] ?? null,
            option_b: options[1] ?? null,
            option_c: options[2] ?? null,
            option_d: options[3] ?? null,
            correct_answer: right >= 0 ? LETTERS[right] : null,
            // No matching option: the teacher has to mark it
            requires_teacher_grading: right < 0,
        };
    }
    if (item.type === 'open') {
        return { ...base, question_type: 'essay', correct_answer: item.answer || null, requires_teacher_grading: true };
    }
    return { ...base, question_type: 'short_answer', correct_answer: item.answer || null };
}

/**
 * Saves a generated set as an exam (draft), adds its questions and, when `publish` is set,
 * publishes it to the chosen group. Returns the created exam.
 */
export async function saveAsExam(result, { subjectId, groupId, publish }) {
    const { data: exam } = await axiosClient.post('/exams', {
        title: result.title,
        subject_id: subjectId,
        group_id: groupId || null,
        total_points: result.items.length,
        passing_score: 50,
        auto_grade: true,
        show_answers: false,
    });
    for (const [i, item] of result.items.entries()) {
        await axiosClient.post(`/exams/${exam.id}/questions`, toExamQuestion(item, i));
    }
    if (publish) await axiosClient.put(`/exams/${exam.id}/publish`);
    return exam;
}
