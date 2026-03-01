const bcrypt = require('bcrypt');

const password = 'SuperAdmin123!';
const saltRounds = 10;

bcrypt.hash(password, saltRounds, function (err, hash) {
    if (err) {
        console.error('Error generating hash:', err);
        process.exit(1);
    }
    console.log('\n=== Password Hash Generated ===');
    console.log('Password:', password);
    console.log('Hash:', hash);
    console.log('\nSQL to update user:');
    console.log(`UPDATE user_credentials SET password_hash = '${hash}' WHERE user_id = (SELECT id FROM users WHERE email = 'mediterasec@gmail.com');`);
    console.log('');
});
