const express = require("express");
const router = express.Router();
const pool = require("../config/database");

// POST testimonial
router.post("/", async (req, res) => {
  try {
    const { name, description, rating } = req.body;

    const result = await pool.query(
      `INSERT INTO adharsh.testimonials (name, description, rating)
       VALUES ($1,$2,$3)
       RETURNING *`,
      [name, description, rating]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// GET testimonials
router.get("/", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM adharsh.testimonials ORDER BY created_at DESC"
    );

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;