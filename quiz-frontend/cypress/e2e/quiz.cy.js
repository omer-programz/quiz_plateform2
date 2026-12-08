function createQuiz(mode) {
  const email = `teacher-${Date.now()}@example.com`
  cy.visit('/teacher/login')
  cy.contains('button', 'Create a new account').click()
  cy.get('[aria-label="Your name"]').type('Class Teacher')
  cy.get('[aria-label="Email"]').type(email)
  cy.get('[aria-label="Password"]').type('Test-only-password')
  cy.contains('button', 'Register').click()
  cy.contains('button', 'Create New Quiz').click()
  cy.get('[placeholder="Quiz title"]').type(`Class ${mode} quiz`)
  cy.get('#quiz-mode').select(mode)
  cy.get('input[type="checkbox"]').uncheck()
  cy.get('[placeholder="Question text"]').type('What is 2 + 2?')
  for (const [index, option] of ['4', '5', '6', '7'].entries()) {
    cy.get(`[placeholder="Option ${index + 1}"]`).type(option)
  }
  cy.contains('button', 'Add Question').click()
  cy.contains('button', 'Save Quiz').click()
}

function join(code) {
  cy.visit('/')
  cy.get('[aria-label="Join code"]').type(code)
  cy.get('[aria-label="Your name"]').type('Class Student')
  cy.get('#roll-number').type('CS-024')
  cy.contains('button', 'Join Quiz').click()
}

describe('Quiz Platform', () => {
  it('publishes an exam, grades a student response and shows the results', () => {
    cy.viewport('iphone-6')
    createQuiz('exam')
    cy.contains('button', 'Start Session').click()
    cy.get('.code-badge').invoke('text').then((code) => join(code))
    cy.contains('button', 'Start Quiz').click()
    cy.contains('button', /^4$/).click()
    cy.contains('button', 'Submit Quiz').click()
    cy.contains('Quiz Submitted')
    cy.get('.result-score').should('have.text', '1 / 1')
    cy.visit('/teacher/dashboard')
    cy.contains('button', 'Results').click()
    cy.contains('td', 'Class Student')
    cy.contains('td', '1 / 1')
    cy.contains('button', 'Download CSV').should('be.enabled')
  })

  it('joins a live lobby and receives the question and grade when the teacher advances', () => {
    createQuiz('live')
    cy.contains('button', 'Open Live Lobby').click()
    cy.location('pathname').should('match', /\/teacher\/live\/\d{6}$/).as('hostPath')
    cy.get('.code-badge').invoke('text').then((code) => join(code))
    cy.contains('button', 'Enter Waiting Room').click()
    cy.contains('h1', 'Waiting Room')
    cy.window().then((appWindow) => {
      const token = appWindow.localStorage.getItem('token')
      cy.get('@hostPath').then((hostPath) => {
        const code = hostPath.split('/').at(-1)
        const advance = (action, expectedPhase, expectedQuestion) => cy.request({
          method: 'POST',
          url: `/api/live/${code}/advance`,
          auth: { bearer: token },
          body: { action, expectedPhase, expectedQuestion },
        })
        advance('start', 'lobby', null)
        cy.contains('h2', 'What is 2 + 2?')
        cy.contains('button', /^4$/).click().should('have.attr', 'aria-pressed', 'true')
        advance('finish', 'question', 0)
        cy.get('.result-score').should('have.text', '1 / 1')
      })
    })
  })
})
