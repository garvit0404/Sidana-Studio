import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './src/models/User.js';

dotenv.config();

const seedAdmin = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const adminPhone = '+919999999999'; // Example admin phone
    let admin = await User.findOne({ phone: adminPhone });

    if (!admin) {
      admin = await User.create({
        phone: adminPhone,
        role: 'admin',
        name: 'Sidana Admin'
      });
      console.log('Admin user created');
    } else {
      admin.role = 'admin';
      await admin.save();
      console.log('Admin user updated');
    }

    mongoose.connection.close();
  } catch (error) {
    console.error('Error seeding admin:', error);
    process.exit(1);
  }
};

seedAdmin();
