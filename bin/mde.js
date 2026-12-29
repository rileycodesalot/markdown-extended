#!/usr/bin/env node
import { main } from '../src/cli.js'

// A reader such as `head` may close the pipe before we finish. That is fine.
process.stdout.on('error', (error) => {
  if (error.code !== 'EPIPE') throw error
})

// Set the code instead of calling process.exit so piped output is flushed.
process.exitCode = main(process.argv.slice(2))
