const path = require('path');
const dotenv = require('dotenv');

dotenv.config();
dotenv.config({ path: path.join(__dirname, '.env') });

const { connectDB, mongoose } = require('./db');
const User = require('./models/User');

async function seedSuperAdmin() {
  const adminPassword = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : '';
  const adminUsername = (process.env.ADMIN_USERNAME || 'superadmin').trim();
  const adminFullName = (process.env.ADMIN_FULL_NAME || 'Super Administrator').trim();

  if (!adminPassword) {
    throw new Error('ADMIN_PASSWORD environment variable is required to seed the superadmin user.');
  }

  await connectDB();

  let user = await User.findOne({ username: adminUsername });
  if (user) {
    user.password = adminPassword;
    user.role = 'super_admin';
    user.department = null;
    user.department_id = null;
    if (!user.full_name) {
      user.full_name = adminFullName;
    }
    await user.save();
    console.log(`Updated superadmin user '${adminUsername}' in MongoDB.`);
  } else {
    user = await User.create({
      username: adminUsername,
      password: adminPassword,
      full_name: adminFullName,
      role: 'super_admin',
      department: null,
      department_id: null
    });
    console.log(`Created superadmin user '${adminUsername}' (ID: ${user.id}) in MongoDB.`);
  }
}

seedSuperAdmin()
  .catch((err) => {
    console.error('Seed error:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
