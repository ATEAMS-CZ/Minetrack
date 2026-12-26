import winston from 'winston'

const { format, transports } = winston

const consoleTimestamp = () => {
  const date = new Date()
  return date.toLocaleTimeString() + ' ' + date.toLocaleDateString()
}

export const logger = winston.createLogger({
  // Enables printf style arguments, e.g. logger.log('info', '%s connected', ip)
  format: format.splat(),
  transports: [
    new transports.File({
      filename: 'minetrack.log',
      format: format.combine(
        format.timestamp(),
        format.json()
      )
    }),
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.timestamp({ format: consoleTimestamp }),
        format.printf(({ timestamp, level, message }) => `${timestamp} - ${level}: ${message}`)
      )
    })
  ]
})
