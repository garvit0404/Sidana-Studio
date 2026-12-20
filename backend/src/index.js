import 'dotenv/config';

import app from './app.js';
import connectDB from './config/db.js';
import logger from './config/logger.js';
import faceService from './services/faceService.js';
import photoQueue from './config/queue.js';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    // Connect to Database
    await connectDB();
    
    // Initialize Face Recognition Models
    await faceService.loadModels();
    
    // Recover pending or interrupted photo processing jobs
    await photoQueue.recoverJobs();
    
    app.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`);
      logger.info('Sidana Studios - Face Recognition Event Photo System (Single-Event Mode)');
    });
  } catch (error) {
    logger.error(`Error starting server: ${error.message}`);
    process.exit(1);
  }
};

startServer();
