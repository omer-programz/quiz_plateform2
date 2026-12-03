import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { User, Quiz, Question, Session, Attempt } from './entities.js'

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL !== 'false',
  connectTimeoutMS: 10000,
  synchronize: true,
  entities: [User, Quiz, Question, Session, Attempt],
})
