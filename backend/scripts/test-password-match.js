const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const pool = new Pool({
    user: 'postgres',
    host: 'localhost',
    database: 'vetraguard',
    password: 'postgres',
    port: 5432,
});

async function testLogin() {
    console.log('\n=== Testing Login for mediterasec@gmail.com ===\n');

    try {
        // Get user and password hash
        const result = await pool.query(`
            SELECT u.id, u.email, u.is_active, uc.password_hash
            FROM users u
            LEFT JOIN user_credentials uc ON u.id = uc.user_id
            WHERE u.email = $1
        `, ['mediterasec@gmail.com']);

        if (result.rows.length === 0) {
            console.log('❌ User not found!');
            process.exit(1);
        }

        const user = result.rows[0];
        console.log('✓ User found:', user.email);
        console.log('✓ User ID:', user.id);
        console.log('✓ Active:', user.is_active);
        console.log('✓ Has password:', user.password_hash ? 'YES' : 'NO');

        if (!user.password_hash) {
            console.log('\n❌ No password hash found!');
            process.exit(1);
        }

        // Test password
        const testPassword = 'SuperAdmin123!';
        console.log('\nTesting password:', testPassword);

        const isMatch = await bcrypt.compare(testPassword, user.password_hash);

        if (isMatch) {
            console.log('\n✅ PASSWORD MATCHES! Login should work.');
        } else {
            console.log('\n❌ PASSWORD DOES NOT MATCH!');
            console.log('Hash in DB:', user.password_hash.substring(0, 30) + '...');

            // Generate new hash and show SQL to update
            const newHash = await bcrypt.hash(testPassword, 10);
            console.log('\nGenerated new hash for "SuperAdmin123!"');
            console.log('\nRun this SQL to fix:');
            console.log(`UPDATE user_credentials SET password_hash = '${newHash}' WHERE user_id = ${user.id};`);
        }

    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

testLogin();
