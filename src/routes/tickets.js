import express from 'express';
import { db } from '../db.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = express.Router();

// Listar todos los tickets (filtrado según rol)
router.get('/', authenticateToken, (req, res) => {
  try {
    const tickets = db.getTickets();
    const users = db.getUsers();

    let filteredTickets = [];

    if (req.user.role === 'cliente') {
      // Clientes solo ven sus propios tickets
      filteredTickets = tickets.filter((t) => t.clientUserId === req.user.id);
    } else {
      // Soporte y Admin ven todos los tickets
      filteredTickets = tickets;
    }

    // Agregar nombres de los involucrados para facilitar la visualización en el frontend
    const enrichedTickets = filteredTickets.map((ticket) => {
      const client = users.find((u) => u.id === ticket.clientUserId);
      const support = users.find((u) => u.id === ticket.supportUserId);
      return {
        ...ticket,
        clientName: client ? client.name : 'Cliente Eliminado',
        clientEmail: client ? client.email : '',
        supportName: support ? support.name : 'Sin Asignar'
      };
    });

    // Ordenar por fecha de actualización descendente (los más recientes primero)
    enrichedTickets.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    res.json(enrichedTickets);
  } catch (error) {
    console.error('Error al listar tickets:', error);
    res.status(500).json({ message: 'Error al obtener los tickets.' });
  }
});

// Obtener un ticket por ID (y su historial de atención)
router.get('/:id', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;
    const tickets = db.getTickets();
    const ticket = tickets.find((t) => t.id === id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket no encontrado.' });
    }

    // Seguridad: Clientes solo pueden ver sus propios tickets
    if (req.user.role === 'cliente' && ticket.clientUserId !== req.user.id) {
      return res.status(403).json({ message: 'No tienes permiso para ver este ticket.' });
    }

    const users = db.getUsers();
    const client = users.find((u) => u.id === ticket.clientUserId);
    const support = users.find((u) => u.id === ticket.supportUserId);

    // Obtener historial y comentarios
    const history = db.getHistory()
      .filter((h) => h.ticketId === id)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)); // De más antiguos a más recientes

    res.json({
      ...ticket,
      clientName: client ? client.name : 'Cliente Eliminado',
      clientEmail: client ? client.email : '',
      supportName: support ? support.name : 'Sin Asignar',
      history
    });
  } catch (error) {
    console.error('Error al obtener detalle del ticket:', error);
    res.status(500).json({ message: 'Error al obtener el detalle del ticket.' });
  }
});

// Crear un nuevo ticket (solo Clientes)
router.post('/', authenticateToken, requireRole(['cliente']), (req, res) => {
  try {
    const { title, description, priority } = req.body;

    if (!title || !description) {
      return res.status(400).json({ message: 'El título y la descripción son obligatorios.' });
    }

    const tickets = db.getTickets();
    const history = db.getHistory();

    const newTicket = {
      id: 't_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
      title,
      description,
      status: 'abierto', // Estado inicial
      priority: priority || 'media', // baja, media, alta
      clientUserId: req.user.id,
      supportUserId: null, // Sin soporte asignado al crear
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    tickets.push(newTicket);
    db.saveTickets(tickets);

    // Crear registro inicial en el historial
    const historyEntry = {
      id: 'h_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
      ticketId: newTicket.id,
      userId: req.user.id,
      userName: req.user.name,
      userRole: req.user.role,
      type: 'create_ticket',
      description: 'Ticket creado e ingresado al sistema.',
      createdAt: new Date().toISOString()
    };

    history.push(historyEntry);
    db.saveHistory(history);

    res.status(201).json({
      message: 'Ticket creado exitosamente.',
      ticket: newTicket
    });
  } catch (error) {
    console.error('Error al crear ticket:', error);
    res.status(500).json({ message: 'Error al crear el ticket.' });
  }
});

// Actualizar ticket (Estado, Asignado, Prioridad, Comentarios)
router.put('/:id', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;
    const { status, supportUserId, priority, comment } = req.body;

    const tickets = db.getTickets();
    const ticketIndex = tickets.findIndex((t) => t.id === id);

    if (ticketIndex === -1) {
      return res.status(404).json({ message: 'Ticket no encontrado.' });
    }

    const ticket = tickets[ticketIndex];

    // Seguridad: Clientes solo pueden modificar su propio ticket (ej: agregar comentarios o cerrarlo)
    if (req.user.role === 'cliente' && ticket.clientUserId !== req.user.id) {
      return res.status(403).json({ message: 'No tienes permiso para modificar este ticket.' });
    }

    const history = db.getHistory();
    const users = db.getUsers();
    let updatedFields = false;

    // 1. Agregar comentario si existe
    if (comment && comment.trim() !== '') {
      const historyEntry = {
        id: 'h_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        ticketId: id,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        type: 'comment',
        description: comment.trim(),
        createdAt: new Date().toISOString()
      };
      history.push(historyEntry);
      updatedFields = true;
    }

    // 2. Modificar Estado (Soporte o Admin, o Cliente si es para Cerrar su propio ticket)
    if (status && status !== ticket.status) {
      // Validar transiciones de estado y roles
      if (req.user.role === 'cliente' && status !== 'cerrado' && status !== 'resuelto') {
        return res.status(403).json({ message: 'Como cliente, solo puedes resolver o cerrar tu ticket.' });
      }

      const prevStatus = ticket.status;
      ticket.status = status;

      const historyEntry = {
        id: 'h_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        ticketId: id,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        type: 'update_status',
        description: `Estado actualizado de "${prevStatus.toUpperCase()}" a "${status.toUpperCase()}".`,
        createdAt: new Date().toISOString()
      };
      history.push(historyEntry);
      updatedFields = true;
    }

    // 3. Modificar Soporte Asignado (Solo Soporte o Admin)
    if (supportUserId !== undefined && supportUserId !== ticket.supportUserId) {
      if (req.user.role === 'cliente') {
        return res.status(403).json({ message: 'Los clientes no pueden asignar responsables.' });
      }

      const prevSupportId = ticket.supportUserId;
      ticket.supportUserId = supportUserId;

      let supportName = 'Sin Asignar';
      if (supportUserId) {
        const supportUser = users.find((u) => u.id === supportUserId);
        if (supportUser) supportName = supportUser.name;
      }

      let descriptionText = `Responsable de soporte actualizado a: ${supportName}.`;
      if (!supportUserId) {
        descriptionText = 'Se removió el responsable asignado al ticket.';
      }

      const historyEntry = {
        id: 'h_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        ticketId: id,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        type: 'assign_support',
        description: descriptionText,
        createdAt: new Date().toISOString()
      };
      history.push(historyEntry);
      updatedFields = true;
    }

    // 4. Modificar Prioridad (Soporte o Admin)
    if (priority && priority !== ticket.priority) {
      if (req.user.role === 'cliente') {
        return res.status(403).json({ message: 'Los clientes no pueden cambiar la prioridad del ticket.' });
      }

      const prevPriority = ticket.priority;
      ticket.priority = priority;

      const historyEntry = {
        id: 'h_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
        ticketId: id,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        type: 'update_priority',
        description: `Prioridad cambiada de "${prevPriority.toUpperCase()}" a "${priority.toUpperCase()}".`,
        createdAt: new Date().toISOString()
      };
      history.push(historyEntry);
      updatedFields = true;
    }

    if (updatedFields) {
      ticket.updatedAt = new Date().toISOString();
      tickets[ticketIndex] = ticket;
      db.saveTickets(tickets);
      db.saveHistory(history);
    }

    res.json({
      message: 'Ticket actualizado exitosamente.',
      ticket: {
        ...ticket,
        history: db.getHistory()
          .filter((h) => h.ticketId === id)
          .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      }
    });
  } catch (error) {
    console.error('Error al actualizar ticket:', error);
    res.status(500).json({ message: 'Error al actualizar el ticket.' });
  }
});

export default router;
