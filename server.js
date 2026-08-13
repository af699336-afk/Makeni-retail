const express = require('express');
const cors = require('cors');
const db = require('./database');

const app = express();
app.use(express.json());
app.use(cors());

// --- PRODUCTS API ---

// 1. Get all products
app.get('/api/products', (req, res) => {
    db.all("SELECT * FROM products", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 2. Add a product (CREATE)
app.post('/api/products', (req, res) => {
    const { name, category, price, stock, image } = req.body;
    db.run(
        `INSERT INTO products (name, category, price, stock, image) VALUES (?, ?, ?, ?, ?)`,
        [name, category, price, stock, image || 'https://via.placeholder.com/150'],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, message: "Product added successfully" });
        }
    );
});

// 3. Update a product (UPDATE)
app.put('/api/products/:id', (req, res) => {
    const { name, category, price, stock, image } = req.body;
    db.run(
        `UPDATE products SET name = ?, category = ?, price = ?, stock = ?, image = ? WHERE id = ?`,
        [name, category, price, stock, image || 'https://via.placeholder.com/150', req.params.id],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            if (this.changes === 0) return res.status(404).json({ error: "Product not found" });
            res.json({ message: "Product updated successfully" });
        }
    );
});

// 4. Delete a product (DELETE)
app.delete('/api/products/:id', (req, res) => {
    db.run(`DELETE FROM products WHERE id = ?`, [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: "Product not found" });
        res.json({ message: "Product deleted successfully" });
    });
});


// --- ORDERS API ---
app.post('/api/orders', (req, res) => {
    const { customer_name, phone, items } = req.body;
    
    if (!items || items.length === 0) {
        return res.status(400).json({ error: "No items in order" });
    }

    let totalAmount = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        db.run(
            `INSERT INTO orders (customer_name, phone, total_amount) VALUES (?, ?, ?)`,
            [customer_name, phone, totalAmount],
            function(err) {
                if (err) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: err.message });
                }

                const orderId = this.lastID;
                let completedItems = 0;

                items.forEach(item => {
                    db.run(
                        `INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)`,
                        [orderId, item.id, item.quantity, item.price]
                    );

                    db.run(
                        `UPDATE products SET stock = stock - ? WHERE id = ?`,
                        [item.quantity, item.id],
                        (err) => {
                            if (err) {
                                db.run('ROLLBACK');
                                return res.status(500).json({ error: err.message });
                            }
                            completedItems++;
                            if (completedItems === items.length) {
                                db.run('COMMIT');
                                res.json({ success: true, orderId, totalAmount });
                            }
                        }
                    );
                });
            }
        );
    });
});


// --- DASHBOARD METRICS API ---
app.get('/api/dashboard/stats', (req, res) => {
    db.get("SELECT SUM(total_amount) as totalSales, COUNT(*) as totalOrders FROM orders", [], (err, salesRow) => {
        if (err) return res.status(500).json({ error: err.message });

        db.all("SELECT * FROM products WHERE stock < 5", [], (err, lowStockRows) => {
            if (err) return res.status(500).json({ error: err.message });

            res.json({
                totalSales: salesRow ? (salesRow.totalSales || 0) : 0,
                totalOrders: salesRow ? (salesRow.totalOrders || 0) : 0,
                lowStockItems: lowStockRows || []
            });
        });
    });
});

const PORT = 5000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});