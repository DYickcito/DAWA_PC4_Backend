import express from 'express';
import { db } from '../db.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = express.Router();

// Listar todos los usuarios (Solo Soporte y Admin)
// Útil para buscar personal de soporte para asignar a los tickets
router.get('/', authenticateToken, requireRole(['soporte', 'admin']), (req, res) => {
  try {
    const users = db.getUsers();
    // Excluir hashes de contraseña por seguridad
    const safeUsers = users.map(({ passwordHash, ...user }) => user);
    res.json(safeUsers);
  } catch (error) {
    console.error('Error al obtener usuarios:', error);
    res.status(500).json({ message: 'Error al obtener los usuarios.' });
  }
});

// Modificar el rol de un usuario (Solo Administrador)
router.put('/:id/role', authenticateToken, requireRole(['admin']), (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    if (!role || !['cliente', 'soporte', 'admin'].includes(role)) {
      return res.status(400).json({ message: 'Rol inválido. Debe ser: cliente, soporte o admin.' });
    }

    const users = db.getUsers();
    const userIndex = users.findIndex((u) => u.id === id);

    if (userIndex === -1) {
      return res.status(404).json({ message: 'Usuario no encontrado.' });
    }

    // Evitar que el administrador se quite su propio rol de admin para no perder acceso
    if (id === req.user.id && role !== 'admin') {
      return res.status(400).json({ message: 'No puedes degradar tu propio rol de administrador.' });
    }

    const prevRole = users[userIndex].role;
    users[userIndex].role = role;
    db.saveUsers(users);

    res.json({
      message: 'Rol de usuario actualizado con éxito.',
      user: {
        id: users[userIndex].id,
        name: users[userIndex].name,
        email: users[userIndex].email,
        role: users[userIndex].role
      }
    });
  } catch (error) {
    console.error('Error al actualizar rol de usuario:', error);
    res.status(500).json({ message: 'Error al actualizar el rol de usuario.' });
  }
});

export default router;
