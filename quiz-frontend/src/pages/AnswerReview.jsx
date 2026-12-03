const labels = {
  correct: 'Correct',
  wrong: 'Wrong',
  unanswered: 'Unanswered',
  selected: 'Submitted',
}

export default function AnswerReview({ answers }) {
  return (
    <ol className="answer-review">
      {answers.map((answer) => (
        <li key={answer.id}>
          <div className="answer-review-heading">
            <strong>{answer.text}</strong>
            <span className={'badge ' + answer.status}>{labels[answer.status]}</span>
          </div>
          <ul className="review-options">
            {answer.options.map((option, index) => {
              const selected = option.index === answer.selectedIndex
              const correct = option.index === answer.correctIndex
              return (
                <li key={option.index} className={correct ? 'correct' : selected ? answer.status : ''}>
                  <span>{String.fromCharCode(65 + index)}. {option.text}</span>
                  {correct && <span className="badge correct">Correct option</span>}
                  {selected && <span className={'badge ' + answer.status}>Selected</span>}
                </li>
              )
            })}
          </ul>
        </li>
      ))}
    </ol>
  )
}
