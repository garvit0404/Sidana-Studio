import logger from '../config/logger.js';

/**
 * Production SMS OTP Dispatcher Service
 * Pluggable provider for Twilio, AWS SNS, Fast2SMS, or secure local dev logging.
 */
class SMSService {
  constructor() {
    this.provider = process.env.SMS_PROVIDER || (process.env.NODE_ENV === 'production' ? 'none' : 'dev-console');
  }

  /**
   * Send an OTP to a target phone number.
   * @param {string} phone - Target phone in E.164 format (+919876543210)
   * @param {string} otp - 6-digit numeric OTP
   * @returns {Promise<{ success: boolean, messageId?: string, error?: string }>}
   */
  async sendOTP(phone, otp) {
    const isProd = process.env.NODE_ENV === 'production';

    // Guard: Never mock OTP silently in production without explicit configuration
    if (isProd && (this.provider === 'dev-console' || this.provider === 'none' || !this.provider)) {
      logger.error('CRITICAL: SMS_PROVIDER is not configured for production environment. Cannot send real OTP.');
      throw new Error('SMS service is not configured for production. Please configure Twilio or another supported SMS provider.');
    }

    if (this.provider === 'twilio') {
      const accountSid = process.env.TWILIO_ACCOUNT_SID;
      const authToken = process.env.TWILIO_AUTH_TOKEN;
      const fromNumber = process.env.TWILIO_FROM_NUMBER;

      if (!accountSid || !authToken || !fromNumber) {
        logger.error('Twilio credentials missing from environment.');
        throw new Error('Twilio SMS provider is misconfigured.');
      }

      try {
        // Dynamic import of twilio if available or https dispatch
        const twilio = (await import('twilio')).default;
        const client = twilio(accountSid, authToken);
        const message = await client.messages.create({
          body: `[Sidana Studios] Your verification code is ${otp}. Valid for 5 minutes. Do not share this code.`,
          from: fromNumber,
          to: phone,
        });

        logger.info(`SMS OTP dispatched via Twilio to ${phone}. Message SID: ${message.sid}`);
        return { success: true, messageId: message.sid };
      } catch (err) {
        logger.error(`Twilio SMS dispatch failed: ${err.message}`);
        throw new Error(`SMS delivery failed: ${err.message}`);
      }
    }

    // Development / Test mode: log directly to developer console
    if (this.provider === 'dev-console' || process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
      console.log(`\x1b[33m[DEV SMS GATEWAY] To: ${phone} | Code: ${otp} | Message: "[Sidana Studios] Your login code is ${otp}"\x1b[0m`);
      return { success: true, messageId: `mock-${Date.now()}` };
    }

    throw new Error(`Unknown SMS provider: ${this.provider}`);
  }
}

export default new SMSService();
