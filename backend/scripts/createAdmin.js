import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/sidana-studios';
const phone = process.argv[2] || '+919999999999';
const name = process.argv[3] || 'Studio Director';

async function main() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(mongoUri);

    const user = await User.findOneAndUpdate(
      { phone: phone.trim().replace(/[\s-]/g, '') },
      {
        $set: {
          role: 'admin',
          name: name,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    console.log('\n===========================================');
    console.log('  SIDANA STUDIOS — ADMIN ACCOUNT PROVISIONED');
    console.log('===========================================');
    console.log(`  User ID: ${user._id}`);
    console.log(`  Role:    ${user.role}`);
    console.log(`  Name:    ${user.name}`);
    console.log('===========================================');
    console.log('\nTo access the Admin Panel:');
    console.log('1. Ensure ADMIN_SECRET_KEY is configured in backend/.env.');
    console.log('2. Start frontend and backend.');
    console.log('3. Navigate to /admin and sign in with ADMIN_SECRET_KEY.\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Failed to provision admin:', err.message);
    process.exit(1);
  }
}

main();
