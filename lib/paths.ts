import fs from 'node:fs'
import path from 'node:path'

function findRootDir (): string {
  let dir = import.meta.dirname

  // The depth depends on whether this is the source file or its compiled version within dist/
  while (!fs.existsSync(path.join(dir, 'package.json')) && dir !== path.dirname(dir)) {
    dir = path.dirname(dir)
  }

  return dir
}

// Contains the configuration files and dist/
export const ROOT_DIR = findRootDir()

// Contains everything written by Minetrack: the database, its daily copies and the log
export const DATA_DIR = path.resolve(process.env.MINETRACK_DATA_DIR || '.')
