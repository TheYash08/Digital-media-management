const fs = require('fs');
const path = require('path');
const { seedUsers, seedTasks, seedNotifications } = require('../models/seedData');

const DB_FILE = path.join(__dirname, '../../data.json');

class DatabaseService {
  constructor() {
    this.data = {
      users: [],
      tasks: [],
      notifications: []
    };
    this.init();
  }

  init() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const fileContent = fs.readFileSync(DB_FILE, 'utf-8');
        this.data = JSON.parse(fileContent);
        // If empty, re-seed
        if (!this.data.users || this.data.users.length === 0) {
          this.seed();
        }
      } else {
        this.seed();
      }
    } catch (error) {
      console.warn('Could not read DB file, resetting to initial seed data:', error.message);
      this.seed();
    }
  }

  seed() {
    this.data = {
      users: JSON.parse(JSON.stringify(seedUsers)),
      tasks: JSON.parse(JSON.stringify(seedTasks)),
      notifications: JSON.parse(JSON.stringify(seedNotifications))
    };
    this.save();
    console.log('Database initialized with Obsidian Media seed data.');
  }

  save() {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (error) {
      console.error('Failed to persist DB to file:', error);
    }
  }

  // Users
  getUsers(filter = {}) {
    return this.data.users.filter(u => {
      if (filter.role && u.role !== filter.role) return false;
      if (filter.managerId && u.managerId !== filter.managerId) return false;
      if (filter.department && u.department !== filter.department) return false;
      if (filter.isActive !== undefined && u.isActive !== filter.isActive) return false;
      return true;
    });
  }

  getUserById(id) {
    return this.data.users.find(u => u.id === id) || null;
  }

  getUserByEmail(email) {
    if (!email) return null;
    return this.data.users.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
  }

  getUserByIdOrEmail(identifier) {
    if (!identifier) return null;
    const clean = identifier.trim().toLowerCase();
    return this.data.users.find(u => 
      (u.id && u.id.toLowerCase() === clean) || 
      (u.email && u.email.toLowerCase() === clean) ||
      (u.username && u.username.toLowerCase() === clean) ||
      (clean === 'emp123' && (u.id === 'emp123' || u.id === 'user_emp_01' || u.role === 'employee')) ||
      (clean === 'mgr123' && (u.id === 'mgr123' || u.id === 'user_mgr_01' || u.role === 'manager')) ||
      (clean === 'owner123' && (u.id === 'owner123' || u.id === 'user_owner_01' || u.role === 'owner'))
    ) || null;
  }

  createUser(userData) {
    const newUser = {
      id: `user_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      createdAt: new Date().toISOString(),
      isActive: true,
      ...userData
    };
    this.data.users.push(newUser);
    this.save();
    return newUser;
  }

  // Tasks
  getTasks(filter = {}) {
    let results = [...this.data.tasks];

    if (filter.role === 'employee' && filter.userId) {
      results = results.filter(t => t.assignedTo === filter.userId);
    } else if (filter.role === 'manager' && filter.userId) {
      // Manager sees tasks they created, managed, or assigned to employees under them
      const myEmployees = this.data.users.filter(u => u.managerId === filter.userId).map(u => u.id);
      results = results.filter(t => t.managerId === filter.userId || t.createdBy === filter.userId || myEmployees.includes(t.assignedTo));
    }
    // Owner sees all tasks

    if (filter.status) {
      results = results.filter(t => t.status.toLowerCase() === filter.status.toLowerCase());
    }
    if (filter.urgency) {
      results = results.filter(t => t.urgency.toLowerCase() === filter.urgency.toLowerCase());
    }
    if (filter.type) {
      results = results.filter(t => t.type.toLowerCase() === filter.type.toLowerCase());
    }
    if (filter.assignedTo) {
      results = results.filter(t => t.assignedTo === filter.assignedTo);
    }
    if (filter.managerId) {
      results = results.filter(t => t.managerId === filter.managerId);
    }
    if (filter.search) {
      const q = filter.search.toLowerCase();
      results = results.filter(t => 
        t.title.toLowerCase().includes(q) || 
        t.description.toLowerCase().includes(q)
      );
    }

    // Sort by latest created or updated
    results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return results;
  }

  getTaskById(id) {
    return this.data.tasks.find(t => t.id === id) || null;
  }

  createTask(taskData, creatorUser) {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    const now = new Date().toISOString();

    const newTask = {
      id: taskId,
      title: taskData.title,
      description: taskData.description || '',
      type: taskData.type || 'video_editing',
      createdBy: creatorUser.id,
      managerId: taskData.managerId || creatorUser.id,
      assignedTo: taskData.assignedTo,
      status: 'not_started',
      urgency: taskData.urgency || 'medium',
      deadline: taskData.deadline,
      createdAt: now,
      startedAt: null,
      submittedAt: null,
      approvedAt: null,
      finishedAt: null,
      attachments: taskData.attachments || [],
      comments: taskData.comments || [],
      activity: [
        {
          id: `act_${Date.now()}`,
          userId: creatorUser.id,
          userName: creatorUser.name,
          action: 'TASK_CREATED',
          message: `Task created and assigned to ${this.getUserById(taskData.assignedTo)?.name || 'employee'}.`,
          timestamp: now
        }
      ]
    };

    this.data.tasks.unshift(newTask);
    this.save();

    // Create notification for assigned employee
    if (taskData.assignedTo) {
      this.createNotification({
        recipientId: taskData.assignedTo,
        type: 'TASK_ASSIGNED',
        title: 'New Task Assigned',
        message: `${creatorUser.name} assigned you "${newTask.title}".`,
        taskId: newTask.id
      });
    }

    return newTask;
  }

  updateTask(id, updates, user, activityNote = null) {
    const taskIndex = this.data.tasks.findIndex(t => t.id === id);
    if (taskIndex === -1) return null;

    const task = this.data.tasks[taskIndex];
    const now = new Date().toISOString();

    const updatedTask = {
      ...task,
      ...updates
    };

    if (activityNote) {
      updatedTask.activity.push({
        id: `act_${Date.now()}_${Math.random().toString(36).substr(2, 3)}`,
        userId: user ? user.id : 'system',
        userName: user ? user.name : 'System',
        action: activityNote.action || 'TASK_UPDATED',
        message: activityNote.message || 'Task details updated.',
        timestamp: now
      });
    }

    this.data.tasks[taskIndex] = updatedTask;
    this.save();
    return updatedTask;
  }

  deleteTask(id) {
    const initialLen = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter(t => t.id !== id);
    this.save();
    return this.data.tasks.length < initialLen;
  }

  // Comments
  addComment(taskId, commentData, user) {
    const task = this.getTaskById(taskId);
    if (!task) return null;

    const newComment = {
      id: `com_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      content: commentData.content,
      isChangeRequest: !!commentData.isChangeRequest,
      createdAt: new Date().toISOString()
    };

    task.comments.push(newComment);
    
    // Add activity record
    task.activity.push({
      id: `act_${Date.now()}`,
      userId: user.id,
      userName: user.name,
      action: commentData.isChangeRequest ? 'CHANGES_REQUESTED' : 'COMMENT_ADDED',
      message: commentData.isChangeRequest 
        ? `${user.name} requested changes: "${commentData.content}"` 
        : `${user.name} commented: "${commentData.content}"`,
      timestamp: new Date().toISOString()
    });

    this.save();
    return newComment;
  }

  // Attachments
  addAttachment(taskId, fileData, user) {
    const task = this.getTaskById(taskId);
    if (!task) return null;

    const newAttachment = {
      id: `att_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      name: fileData.name,
      size: fileData.size || '1.2 MB',
      type: fileData.type || 'application/octet-stream',
      url: fileData.url || '#',
      uploadedBy: user.id,
      uploadedAt: new Date().toISOString()
    };

    task.attachments.push(newAttachment);

    task.activity.push({
      id: `act_${Date.now()}`,
      userId: user.id,
      userName: user.name,
      action: 'FILE_UPLOADED',
      message: `${user.name} uploaded attachment: ${fileData.name}`,
      timestamp: new Date().toISOString()
    });

    this.save();
    return newAttachment;
  }

  // Notifications
  getNotifications(userId) {
    return this.data.notifications
      .filter(n => n.recipientId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  createNotification(notifData) {
    const newNotif = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      recipientId: notifData.recipientId,
      type: notifData.type || 'TASK_UPDATE',
      title: notifData.title,
      message: notifData.message,
      taskId: notifData.taskId || null,
      read: false,
      createdAt: new Date().toISOString()
    };
    this.data.notifications.unshift(newNotif);
    this.save();
    return newNotif;
  }

  markNotificationRead(id, userId) {
    const notif = this.data.notifications.find(n => n.id === id && n.recipientId === userId);
    if (notif) {
      notif.read = true;
      this.save();
      return true;
    }
    return false;
  }

  markAllNotificationsRead(userId) {
    let updated = 0;
    this.data.notifications.forEach(n => {
      if (n.recipientId === userId && !n.read) {
        n.read = true;
        updated++;
      }
    });
    if (updated > 0) this.save();
    return updated;
  }
}

const db = new DatabaseService();
module.exports = db;
