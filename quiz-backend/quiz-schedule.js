import { HttpError } from './http-errors.js'

export function requireQuizWindow(quiz, now = Date.now()) {
  if (quiz.opensAt && now < quiz.opensAt.getTime()) {
    throw new HttpError(409, 'This quiz has not opened yet')
  }
  if (quiz.closesAt && now >= quiz.closesAt.getTime()) {
    throw new HttpError(409, 'This quiz is closed')
  }
}

export function quizClassDetails(quiz) {
  return {
    department: quiz.department,
    classSection: quiz.classSection,
    opensAt: quiz.opensAt,
    closesAt: quiz.closesAt,
  }
}
