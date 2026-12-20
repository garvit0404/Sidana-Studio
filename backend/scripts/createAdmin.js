import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/sidana-studios';
const phone = process.argv[2] || '+919999999999';
const name = process.argv[3] || 'Studio Director';

async function main() {
  try {
    console.log(`Connecting to MongoDB at ${mongoUri}...`);
    await mongoose.connect(mongoUri);

    const user = await User.findOneAndUpdate(
      { phone: phone.trim().replace(/[\s-]/g, '') },
      {
        $set: {
          role: 'admin',
          name: name,
        },
      },
      { upsert: true, new: true }
    );

    console.log('\n===========================================');
    console.log('  SIDANA STUDIOS — ADMIN ACCOUNT PROVISIONED');
    console.log('===========================================');
    console.log(`  User ID: ${user._id}`);
    console.log(`  Phone:   ${user.phone}`);
    console.log(`  Role:    ${user.role}`);
    console.log(`  Name:    ${user.name}`);
    console.log('===========================================');
    console.log('\nTo access the Admin Panel:');
    console.log('1. Start frontend and backend.');
    console.log(`2. Log in at http://localhost:3000/access-photos with ${user.phone}`);
    console.log('3. Navigate to http://localhost:3000/admin\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Failed to provision admin:', err.message);
    process.exit(1);
  }
}

main();
