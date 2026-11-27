const path = require('path');
const dotenv = require('dotenv');

dotenv.config();
dotenv.config({ path: path.join(__dirname, '.env') });

const { connectDB, mongoose } = require('./db');
const User = require('./models/User');
const Department = require('./models/Department');

const RIT_DEPARTMENTS = [
  { id: 1, code: 'CSE', name: 'Computer Science and Engineering (CSE)', banner_image: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=1200&auto=format&fit=crop&q=80', description: 'Empowering students with advanced computing paradigms, software engineering, algorithmic design, and cutting-edge research.' },
  { id: 2, code: 'CSE-AIML', name: 'CSE (Artificial Intelligence and Machine Learning)', banner_image: 'https://images.unsplash.com/photo-1527474305487-b87b222841cc?w=1200&auto=format&fit=crop&q=80', description: 'Specializing in deep learning, intelligent autonomous systems, computer vision, data engineering, and modern neural network architectures.' },
  { id: 3, code: 'MECH', name: 'Mechanical Engineering', banner_image: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=1200&auto=format&fit=crop&q=80', description: 'Foundational engineering focusing on thermal sciences, CAD/CAM/CAE, manufacturing innovation, fluid mechanics, and machine design.' },
  { id: 4, code: 'CIVIL', name: 'Civil Engineering', banner_image: 'https://images.unsplash.com/photo-1590069261209-f8e9b8642343?w=1200&auto=format&fit=crop&q=80', description: 'Leading innovations in sustainable infrastructure, structural engineering, surveying, geotechnical engineering, and smart construction.' },
  { id: 5, code: 'ELECTRICAL', name: 'Electrical Engineering', banner_image: 'https://images.unsplash.com/photo-1473341304170-971dccb5ac1e?w=1200&auto=format&fit=crop&q=80', description: 'Focuses on electrical power systems, smart grids, industrial power electronics, renewable energy, and electric drives.' },
  { id: 6, code: 'E&TC', name: 'Electronics and Telecommunication Engineering (E&TC)', banner_image: 'https://images.unsplash.com/photo-1517059224940-d4af9eec41b7?w=1200&auto=format&fit=crop&q=80', description: 'Covers telecommunications, VLSI systems, microcontrollers, embedded IoT devices, digital signal processing, and RF engineering.' },
  { id: 7, code: 'MCA-BCA', name: 'Department of Computer Applications (MCA / BCA)', banner_image: 'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=1200&auto=format&fit=crop&q=80', description: 'Professional computing education focusing on full-stack web and mobile application engineering, database administration, and software methodologies.' },
  { id: 8, code: 'DMS', name: 'Department of Management Studies (MBA / BBA)', banner_image: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=1200&auto=format&fit=crop&q=80', description: 'Cultivating leadership, corporate strategy, marketing, finance, human resources, and entrepreneurship.' },
  { id: 10, code: 'CSIT', name: 'Computer Science and Information Technology (CSIT)', banner_image: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=1200&auto=format&fit=crop&q=80', description: 'Focuses on enterprise cloud architectures, IT infrastructure, network security, and scalable software solutions.' },
  { id: 11, code: 'ROBOTICS', name: 'Robotics and Automation', banner_image: 'https://images.unsplash.com/photo-1485827404703-89b55fcc595e?w=1200&auto=format&fit=crop&q=80', description: 'Developing autonomous robots, industrial automation systems, sensor integration, robotic kinematics, and AI-driven control.' },
  { id: 12, code: 'MECHATRONICS', name: 'Mechatronics Engineering', banner_image: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1200&auto=format&fit=crop&q=80', description: 'A multidisciplinary branch integrating mechanical systems, electronic hardware, control automation, and computer engineering.' },
  { id: 13, code: 'FE', name: 'Sciences and Humanities', banner_image: 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1200&auto=format&fit=crop&q=80', description: 'Building rigorous foundational competence for first-year engineering students across applied physics, chemistry, mathematics, and professional communication.' },
  { id: 14, code: 'IT', name: 'Information Technology (IT)', banner_image: 'https://images.unsplash.com/photo-1504639725590-34d0984388bd?w=1200&auto=format&fit=crop&q=80', description: 'Advancing information systems, cybersecurity, web technologies, database administration, and software development.' },
  { id: 15, code: 'AUTO', name: 'Automotive Technology (Automobile Engineering)', banner_image: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=1200&auto=format&fit=crop&q=80', description: 'Specialized studies in automotive design, EV vehicle powertrain systems, IC engines, vehicle dynamics, and aerodynamics.' },
  { id: 16, code: 'DESIGN', name: 'Department of Design (B.Des)', banner_image: 'https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?w=1200&auto=format&fit=crop&q=80', description: 'Fostering industrial product design, UI/UX aesthetics, design thinking, ergonomic modeling, and creative visual communication.' },
  { id: 17, code: 'DIPLOMA', name: 'Diploma (Polytechnic) Wing', banner_image: 'https://images.unsplash.com/photo-1581092335397-9583fe92d232?w=1200&auto=format&fit=crop&q=80', description: 'Comprehensive polytechnic engineering education imparting hands-on technical skills, workshop mastery, and practical industrial training.' }
];

async function seed() {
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

  let insertedDepts = 0;
  for (const dept of RIT_DEPARTMENTS) {
    const exists = await Department.findOne({ code: dept.code });
    if (!exists) {
      await Department.create(dept);
      insertedDepts += 1;
    }
  }
  console.log(`Departments checked: ${insertedDepts} added, ${RIT_DEPARTMENTS.length - insertedDepts} already present.`);
}

seed()
  .catch((err) => {
    console.error('Seed error:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
