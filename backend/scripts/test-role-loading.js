const { Pool } = require('pg');

const pool = new Pool({
    user: 'postgres',
    host: 'localhost',
    database: 'vetraguard',
    port: 5432,
});

async function testRoleLoading() {
    console.log('\n=== Testing Role Loading for User ID 16 ===\n');

    try {
        // Check user_roles table
        const userRolesResult = await pool.query(`
            SELECT ur.user_id, ur.role_id, r.name as role_name
            FROM user_roles ur
            JOIN roles r ON ur.role_id = r.id
            WHERE ur.user_id = 16
        `);

        console.log('User Roles from DB:', userRolesResult.rows);

        if (userRolesResult.rows.length === 0) {
            console.log('\n❌ No roles assigned to user!');
            console.log('\nFixing: Assigning super_admin role...');

            await pool.query(`
                INSERT INTO user_roles (user_id, role_id)
                SELECT 16, id FROM roles WHERE name = 'super_admin'
                ON CONFLICT DO NOTHING
            `);

            console.log('✅ Role assigned!');
        } else {
            console.log('✅ User has roles assigned');
        }

    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        await pool.end();
    }
}

testRoleLoading();
