import { EntitySchema } from 'typeorm'

export const User = new EntitySchema({
  name: 'User',
  tableName: 'users',
  columns: {
    id: { type: 'int', primary: true, generated: 'increment' },
    name: { type: 'varchar', length: 100 },
    email: { type: 'varchar', length: 150, unique: true },
    passwordHash: { type: 'varchar', length: 255 },
    role: { type: 'varchar', length: 20, default: 'teacher' },
    createdAt: { type: 'timestamptz', createDate: true },
  },
})

export const Quiz = new EntitySchema({
  name: 'Quiz',
  tableName: 'quizzes',
  columns: {
    id: { type: 'int', primary: true, generated: 'increment' },
    title: { type: 'varchar', length: 200 },
    department: { type: 'varchar', length: 100, nullable: true },
    classSection: { type: 'varchar', length: 100, nullable: true },
    opensAt: { type: 'timestamptz', nullable: true },
    closesAt: { type: 'timestamptz', nullable: true },
    mode: { type: 'varchar', length: 10, default: 'exam' },
    gradingMode: { type: 'varchar', length: 10, default: 'automatic' },
    antiCheat: { type: 'boolean', default: true },
    secondsPerQuestion: { type: 'int', default: 60 },
    durationSeconds: { type: 'int', nullable: true },
    showResults: { type: 'boolean', default: true },
    archivedAt: { type: 'timestamptz', nullable: true },
    preventPaste: { type: 'boolean', default: true },
    createdAt: { type: 'timestamptz', createDate: true },
  },
  relations: {
    teacher: { type: 'many-to-one', target: 'User', joinColumn: { name: 'teacher_id' }, onDelete: 'CASCADE' },
    questions: { type: 'one-to-many', target: 'Question', inverseSide: 'quiz' },
  },
})

export const Question = new EntitySchema({
  name: 'Question',
  tableName: 'questions',
  columns: {
    id: { type: 'int', primary: true, generated: 'increment' },
    text: { type: 'text' },
    type: { type: 'varchar', length: 16, default: 'mcq' },
    options: { type: 'jsonb' },
    correctIndex: { type: 'int', nullable: true },
    marks: { type: 'int', default: 1 },
    seconds: { type: 'int', nullable: true },
    expectedAnswer: { type: 'text', nullable: true },
    maxWords: { type: 'int', nullable: true },
    position: { type: 'int', default: 0 },
  },
  relations: {
    quiz: { type: 'many-to-one', target: 'Quiz', inverseSide: 'questions', joinColumn: { name: 'quiz_id' }, onDelete: 'CASCADE' },
  },
})

export const Session = new EntitySchema({
  name: 'Session',
  tableName: 'sessions',
  columns: {
    id: { type: 'int', primary: true, generated: 'increment' },
    code: { type: 'varchar', length: 6, unique: true },
    status: { type: 'varchar', length: 10, default: 'open' },
    livePhase: { type: 'varchar', length: 12, nullable: true },
    liveQuestion: { type: 'int', nullable: true },
    liveEndsAt: { type: 'timestamptz', nullable: true },
    createdAt: { type: 'timestamptz', createDate: true },
  },
  relations: {
    quiz: { type: 'many-to-one', target: 'Quiz', joinColumn: { name: 'quiz_id' }, onDelete: 'CASCADE' },
    attempts: { type: 'one-to-many', target: 'Attempt', inverseSide: 'session' },
  },
})

export const Attempt = new EntitySchema({
  name: 'Attempt',
  tableName: 'attempts',
  columns: {
    id: { type: 'int', primary: true, generated: 'increment' },
    studentName: { type: 'varchar', length: 50 },
    rollNumber: { type: 'varchar', length: 40, nullable: true },
    historyCodeHash: { type: 'varchar', length: 64, nullable: true },
    order: { type: 'jsonb' },
    answers: { type: 'jsonb', default: () => "'{}'" },
    grades: { type: 'jsonb', default: () => "'{}'" },
    currentQuestionPosition: { type: 'int', default: 0 },
    questionEndsAt: { type: 'timestamptz', nullable: true },
    status: { type: 'varchar', length: 20, default: 'in-progress' },
    reason: { type: 'varchar', length: 100, nullable: true },
    score: { type: 'int', default: 0 },
    total: { type: 'int', default: 0 },
    startedAt: { type: 'timestamptz' },
    endsAt: { type: 'timestamptz' },
    submittedAt: { type: 'timestamptz', nullable: true },
    gradePublishedAt: { type: 'timestamptz', nullable: true },
  },
  indices: [{ columns: ['historyCodeHash', 'rollNumber'] }],
  relations: {
    session: { type: 'many-to-one', target: 'Session', inverseSide: 'attempts', joinColumn: { name: 'session_id' }, onDelete: 'CASCADE' },
  },
})
