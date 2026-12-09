const bcrypt = require('bcryptjs');

// Pre-computed hash for 'password123'
const defaultPasswordHash = bcrypt.hashSync('password123', 10);

const seedUsers = [
  {
    id: 'emp123',
    name: 'Rahul Patel (Employee Demo)',
    email: 'emp123@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'video_editing',
    managerId: 'mgr123',
    avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    title: 'Senior Video Editor',
    isActive: true,
    createdAt: '2026-02-01T10:00:00.000Z'
  },
  {
    id: 'mgr123',
    name: 'Amit Verma (Manager Demo)',
    email: 'mgr123@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'manager',
    department: 'video_editing',
    managerId: 'owner123',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    title: 'Lead Post-Production Manager',
    isActive: true,
    createdAt: '2026-01-15T11:00:00.000Z'
  },
  {
    id: 'owner123',
    name: 'Aryan Sharma (Owner Demo)',
    email: 'owner123@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'owner',
    department: 'management',
    managerId: null,
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    title: 'Founder & Creative Director',
    isActive: true,
    createdAt: '2026-01-10T10:00:00.000Z'
  },
  {
    id: 'user_owner_01',
    name: 'Aryan Sharma',
    email: 'owner@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'owner',
    department: 'management',
    managerId: null,
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    title: 'Founder & Creative Director',
    isActive: true,
    createdAt: '2026-01-10T10:00:00.000Z'
  },
  {
    id: 'user_mgr_01',
    name: 'Amit Verma',
    email: 'amit.manager@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'manager',
    department: 'video_editing',
    managerId: 'user_owner_01',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    title: 'Lead Post-Production Manager',
    isActive: true,
    createdAt: '2026-01-15T11:00:00.000Z'
  },
  {
    id: 'user_mgr_02',
    name: 'Neha Kapoor',
    email: 'neha.manager@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'manager',
    department: 'graphic_design',
    managerId: 'user_owner_01',
    avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
    title: 'Design & Visual Strategy Lead',
    isActive: true,
    createdAt: '2026-01-18T09:30:00.000Z'
  },
  {
    id: 'user_emp_01',
    name: 'Rahul Patel',
    email: 'rahul.editor@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'video_editing',
    managerId: 'user_mgr_01',
    avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    title: 'Senior Video Editor',
    isActive: true,
    createdAt: '2026-02-01T10:00:00.000Z'
  },
  {
    id: 'user_emp_02',
    name: 'Vikram Malhotra',
    email: 'vikram.editor@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'video_editing',
    managerId: 'user_mgr_01',
    avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80',
    title: 'Commercial Video Editor',
    isActive: true,
    createdAt: '2026-02-05T10:00:00.000Z'
  },
  {
    id: 'user_emp_03',
    name: 'Priya Shah',
    email: 'priya.designer@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'graphic_design',
    managerId: 'user_mgr_02',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    title: 'Brand Identity Designer',
    isActive: true,
    createdAt: '2026-02-10T10:00:00.000Z'
  },
  {
    id: 'user_emp_04',
    name: 'Ananya Roy',
    email: 'ananya.designer@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'graphic_design',
    managerId: 'user_mgr_02',
    avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
    title: 'Marketing & Social Media Designer',
    isActive: true,
    createdAt: '2026-02-12T10:00:00.000Z'
  },
  {
    id: 'user_emp_05',
    name: 'Jay Mehta',
    email: 'jay.motion@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'motion_graphics',
    managerId: 'user_mgr_01',
    avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80',
    title: '2D/3D Motion Designer',
    isActive: true,
    createdAt: '2026-02-15T10:00:00.000Z'
  },
  {
    id: 'user_emp_06',
    name: 'Rohit Joshi',
    email: 'rohit.motion@obsidianmedia.test',
    passwordHash: defaultPasswordHash,
    role: 'employee',
    department: 'motion_graphics',
    managerId: 'user_mgr_02',
    avatarUrl: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=150&auto=format&fit=crop&q=80',
    title: 'VFX & Title Animator',
    isActive: true,
    createdAt: '2026-02-20T10:00:00.000Z'
  }
];

const seedTasks = [
  {
    id: 'task_001',
    title: 'Nike Autumn Campaign — 30s Dynamic Reel',
    description: 'Create a high-energy 30-second Instagram Reel from 4K B-roll footage. Focus on snappy rhythm cuts sync to the beat, speed ramps, and crisp sound design.',
    type: 'video_editing',
    createdBy: 'user_mgr_01',
    managerId: 'user_mgr_01',
    assignedTo: 'user_emp_01',
    status: 'in_progress',
    urgency: 'high',
    deadline: '2026-09-18T18:00:00.000Z',
    createdAt: '2026-09-15T09:00:00.000Z',
    startedAt: '2026-09-15T11:15:00.000Z',
    submittedAt: null,
    approvedAt: null,
    finishedAt: null,
    attachments: [
      {
        id: 'att_001',
        name: 'Nike_Raw_Footage_Batch1.mp4',
        size: '142 MB',
        type: 'video/mp4',
        url: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?w=800&auto=format&fit=crop&q=80',
        uploadedBy: 'user_mgr_01',
        uploadedAt: '2026-09-15T09:05:00.000Z'
      },
      {
        id: 'att_002',
        name: 'Brand_Guidelines_Nike2026.pdf',
        size: '4.8 MB',
        type: 'application/pdf',
        url: '#',
        uploadedBy: 'user_mgr_01',
        uploadedAt: '2026-09-15T09:06:00.000Z'
      }
    ],
    comments: [
      {
        id: 'com_001',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        userRole: 'manager',
        content: 'Please make sure the opening 3 seconds have punchy hook visuals. Client wants retention above 75%.',
        createdAt: '2026-09-15T09:10:00.000Z'
      },
      {
        id: 'com_002',
        userId: 'user_emp_01',
        userName: 'Rahul Patel',
        userRole: 'employee',
        content: 'Understood Amit! I am laying down the audio bed with sound effects right now.',
        createdAt: '2026-09-15T11:20:00.000Z'
      }
    ],
    activity: [
      {
        id: 'act_001',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        action: 'TASK_CREATED',
        message: 'Task created and assigned to Rahul Patel.',
        timestamp: '2026-09-15T09:00:00.000Z'
      },
      {
        id: 'act_002',
        userId: 'user_emp_01',
        userName: 'Rahul Patel',
        action: 'TASK_STARTED',
        message: 'Rahul Patel started working on this task.',
        timestamp: '2026-09-15T11:15:00.000Z'
      }
    ]
  },
  {
    id: 'task_002',
    title: 'Aura Fintech — Mobile App Launch Key Visuals',
    description: 'Design key visual social assets and carousels for Aura Fintech app launch on iOS and Android. Modern glassmorphism UI accents with clean typography.',
    type: 'graphic_design',
    createdBy: 'user_mgr_02',
    managerId: 'user_mgr_02',
    assignedTo: 'user_emp_03',
    status: 'shared_for_approval',
    urgency: 'high',
    deadline: '2026-09-17T17:00:00.000Z',
    createdAt: '2026-09-14T10:00:00.000Z',
    startedAt: '2026-09-14T12:00:00.000Z',
    submittedAt: '2026-09-16T15:30:00.000Z',
    approvedAt: null,
    finishedAt: null,
    attachments: [
      {
        id: 'att_003',
        name: 'Aura_KeyVisual_v1_Export.zip',
        size: '34.2 MB',
        type: 'application/zip',
        url: '#',
        uploadedBy: 'user_emp_03',
        uploadedAt: '2026-09-16T15:25:00.000Z'
      }
    ],
    comments: [
      {
        id: 'com_003',
        userId: 'user_emp_03',
        userName: 'Priya Shah',
        userRole: 'employee',
        content: 'Submitted 6 variations of the feed posts and story formats. Included both light and dark UI mockups.',
        createdAt: '2026-09-16T15:30:00.000Z'
      }
    ],
    activity: [
      {
        id: 'act_003',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_CREATED',
        message: 'Task created and assigned to Priya Shah.',
        timestamp: '2026-09-14T10:00:00.000Z'
      },
      {
        id: 'act_004',
        userId: 'user_emp_03',
        userName: 'Priya Shah',
        action: 'TASK_STARTED',
        message: 'Priya Shah started working on this task.',
        timestamp: '2026-09-14T12:00:00.000Z'
      },
      {
        id: 'act_005',
        userId: 'user_emp_03',
        userName: 'Priya Shah',
        action: 'TASK_SUBMITTED',
        message: 'Priya Shah submitted the task for manager review.',
        timestamp: '2026-09-16T15:30:00.000Z'
      }
    ]
  },
  {
    id: 'task_003',
    title: 'CyberVibe — 3D Logo Reveal & Stinger Transition',
    description: 'Create an energetic 3D metallic logo explosion and stinger transition for YouTube videos and Twitch streaming broadcasts.',
    type: 'motion_graphics',
    createdBy: 'user_mgr_01',
    managerId: 'user_mgr_01',
    assignedTo: 'user_emp_05',
    status: 'changes_requested',
    urgency: 'medium',
    deadline: '2026-09-19T20:00:00.000Z',
    createdAt: '2026-09-13T14:00:00.000Z',
    startedAt: '2026-09-14T09:30:00.000Z',
    submittedAt: '2026-09-15T16:00:00.000Z',
    approvedAt: null,
    finishedAt: null,
    attachments: [
      {
        id: 'att_004',
        name: 'CyberVibe_LogoReveal_Draft1.mov',
        size: '56 MB',
        type: 'video/quicktime',
        url: '#',
        uploadedBy: 'user_emp_05',
        uploadedAt: '2026-09-15T15:50:00.000Z'
      }
    ],
    comments: [
      {
        id: 'com_004',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        userRole: 'manager',
        content: 'Changes Requested: The chrome shader is too reflective and obscures the letters. Please tone down the bloom by 30% and speed up the outro stinger wipe.',
        createdAt: '2026-09-15T18:00:00.000Z',
        isChangeRequest: true
      }
    ],
    activity: [
      {
        id: 'act_006',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        action: 'TASK_CREATED',
        message: 'Task created and assigned to Jay Mehta.',
        timestamp: '2026-09-13T14:00:00.000Z'
      },
      {
        id: 'act_007',
        userId: 'user_emp_05',
        userName: 'Jay Mehta',
        action: 'TASK_STARTED',
        message: 'Jay Mehta started the task.',
        timestamp: '2026-09-14T09:30:00.000Z'
      },
      {
        id: 'act_008',
        userId: 'user_emp_05',
        userName: 'Jay Mehta',
        action: 'TASK_SUBMITTED',
        message: 'Jay Mehta submitted draft for approval.',
        timestamp: '2026-09-15T16:00:00.000Z'
      },
      {
        id: 'act_009',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        action: 'CHANGES_REQUESTED',
        message: 'Amit Verma requested changes: Tone down bloom and speed up stinger wipe.',
        timestamp: '2026-09-15T18:00:00.000Z'
      }
    ]
  },
  {
    id: 'task_004',
    title: 'Spotify India — Top Hits Podcast Cover Art Redesign',
    description: 'Design official podcast artwork adhering to Spotify Master Brand specs. Clean typography, striking visual contrast, 3000x3000px high-res.',
    type: 'graphic_design',
    createdBy: 'user_mgr_02',
    managerId: 'user_mgr_02',
    assignedTo: 'user_emp_04',
    status: 'finished',
    urgency: 'low',
    deadline: '2026-09-16T12:00:00.000Z',
    createdAt: '2026-09-10T11:00:00.000Z',
    startedAt: '2026-09-11T10:00:00.000Z',
    submittedAt: '2026-09-14T16:00:00.000Z',
    approvedAt: '2026-09-15T10:30:00.000Z',
    finishedAt: '2026-09-15T10:30:00.000Z',
    attachments: [
      {
        id: 'att_005',
        name: 'Spotify_TopHits_Cover_Final.png',
        size: '8.4 MB',
        type: 'image/png',
        url: 'https://images.unsplash.com/photo-1614680376593-902f749f7ffc?w=800&auto=format&fit=crop&q=80',
        uploadedBy: 'user_emp_04',
        uploadedAt: '2026-09-14T15:50:00.000Z'
      }
    ],
    comments: [
      {
        id: 'com_005',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        userRole: 'manager',
        content: 'Brilliant layout Ananya! Approved and marked as completed.',
        createdAt: '2026-09-15T10:30:00.000Z'
      }
    ],
    activity: [
      {
        id: 'act_010',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_CREATED',
        message: 'Task created.',
        timestamp: '2026-09-10T11:00:00.000Z'
      },
      {
        id: 'act_011',
        userId: 'user_emp_04',
        userName: 'Ananya Roy',
        action: 'TASK_STARTED',
        message: 'Ananya started work.',
        timestamp: '2026-09-11T10:00:00.000Z'
      },
      {
        id: 'act_012',
        userId: 'user_emp_04',
        userName: 'Ananya Roy',
        action: 'TASK_SUBMITTED',
        message: 'Ananya submitted for review.',
        timestamp: '2026-09-14T16:00:00.000Z'
      },
      {
        id: 'act_013',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_APPROVED',
        message: 'Neha approved the work.',
        timestamp: '2026-09-15T10:30:00.000Z'
      },
      {
        id: 'act_014',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_FINISHED',
        message: 'Task marked finished.',
        timestamp: '2026-09-15T10:30:00.000Z'
      }
    ]
  },
  {
    id: 'task_005',
    title: 'RedBull Extreme Series — Drone Race Promo Cut',
    description: '60-second horizontal high-octane video for YouTube with kinetic subtitles, color grading in S-Log3, and custom sound design.',
    type: 'video_editing',
    createdBy: 'user_mgr_01',
    managerId: 'user_mgr_01',
    assignedTo: 'user_emp_02',
    status: 'not_started',
    urgency: 'high',
    deadline: '2026-09-17T12:00:00.000Z',
    createdAt: '2026-09-16T10:00:00.000Z',
    startedAt: null,
    submittedAt: null,
    approvedAt: null,
    finishedAt: null,
    attachments: [
      {
        id: 'att_006',
        name: 'RedBull_FPV_Drone_Footage.zip',
        size: '320 MB',
        type: 'application/zip',
        url: '#',
        uploadedBy: 'user_mgr_01',
        uploadedAt: '2026-09-16T10:02:00.000Z'
      }
    ],
    comments: [],
    activity: [
      {
        id: 'act_015',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        action: 'TASK_CREATED',
        message: 'Task created and assigned to Vikram Malhotra.',
        timestamp: '2026-09-16T10:00:00.000Z'
      }
    ]
  },
  {
    id: 'task_006',
    title: 'Meta Horizon — Product Interface Explainer (15s)',
    description: 'Create sleek kinetic typography and animated UI walkthrough showcasing spatial computing gestures and holographic windows.',
    type: 'motion_graphics',
    createdBy: 'user_mgr_02',
    managerId: 'user_mgr_02',
    assignedTo: 'user_emp_06',
    status: 'in_progress',
    urgency: 'medium',
    deadline: '2026-09-20T18:00:00.000Z',
    createdAt: '2026-09-15T14:00:00.000Z',
    startedAt: '2026-09-16T09:00:00.000Z',
    submittedAt: null,
    approvedAt: null,
    finishedAt: null,
    attachments: [],
    comments: [],
    activity: [
      {
        id: 'act_016',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_CREATED',
        message: 'Task created and assigned to Rohit Joshi.',
        timestamp: '2026-09-15T14:00:00.000Z'
      },
      {
        id: 'act_017',
        userId: 'user_emp_06',
        userName: 'Rohit Joshi',
        action: 'TASK_STARTED',
        message: 'Rohit started work on storyboard animatics.',
        timestamp: '2026-09-16T09:00:00.000Z'
      }
    ]
  },
  {
    id: 'task_007',
    title: 'Zomato Gold — Monsoon Festival Billboard & Banner Pack',
    description: 'Design outdoor hoarding (20x10ft) and accompanying digital display ads for monsoon food festival.',
    type: 'graphic_design',
    createdBy: 'user_mgr_02',
    managerId: 'user_mgr_02',
    assignedTo: 'user_emp_03',
    status: 'not_started',
    urgency: 'medium',
    deadline: '2026-09-21T18:00:00.000Z',
    createdAt: '2026-09-16T11:00:00.000Z',
    startedAt: null,
    submittedAt: null,
    approvedAt: null,
    finishedAt: null,
    attachments: [],
    comments: [],
    activity: [
      {
        id: 'act_018',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_CREATED',
        message: 'Task assigned to Priya Shah.',
        timestamp: '2026-09-16T11:00:00.000Z'
      }
    ]
  },
  {
    id: 'task_008',
    title: 'Apple Music Spotlight — Artist Interview Quick Cut',
    description: '3-minute YouTube portrait cut with lower thirds, sound leveling, and multicam synchronization.',
    type: 'video_editing',
    createdBy: 'user_mgr_01',
    managerId: 'user_mgr_01',
    assignedTo: 'user_emp_01',
    status: 'shared_for_approval',
    urgency: 'high',
    deadline: '2026-09-16T19:00:00.000Z',
    createdAt: '2026-09-14T11:00:00.000Z',
    startedAt: '2026-09-14T14:00:00.000Z',
    submittedAt: '2026-09-16T17:00:00.000Z',
    approvedAt: null,
    finishedAt: null,
    attachments: [
      {
        id: 'att_007',
        name: 'Apple_Spotlight_Cut_v2.mp4',
        size: '188 MB',
        type: 'video/mp4',
        url: '#',
        uploadedBy: 'user_emp_01',
        uploadedAt: '2026-09-16T16:55:00.000Z'
      }
    ],
    comments: [
      {
        id: 'com_006',
        userId: 'user_emp_01',
        userName: 'Rahul Patel',
        userRole: 'employee',
        content: 'Ready for final QA! Subtitles are burned in and color balanced to match studio lighting.',
        createdAt: '2026-09-16T17:00:00.000Z'
      }
    ],
    activity: [
      {
        id: 'act_019',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        action: 'TASK_CREATED',
        message: 'Task assigned to Rahul Patel.',
        timestamp: '2026-09-14T11:00:00.000Z'
      },
      {
        id: 'act_020',
        userId: 'user_emp_01',
        userName: 'Rahul Patel',
        action: 'TASK_STARTED',
        message: 'Rahul started video editing.',
        timestamp: '2026-09-14T14:00:00.000Z'
      },
      {
        id: 'act_021',
        userId: 'user_emp_01',
        userName: 'Rahul Patel',
        action: 'TASK_SUBMITTED',
        message: 'Rahul submitted for approval.',
        timestamp: '2026-09-16T17:00:00.000Z'
      }
    ]
  },
  {
    id: 'task_009',
    title: 'BMW i8 Electric — 3D Cyberpunk Showreel Intro',
    description: 'Design a 10s futuristic intro teaser with neon lighting, particle sparks, and wireframe 3D grid lines.',
    type: 'motion_graphics',
    createdBy: 'user_mgr_01',
    managerId: 'user_mgr_01',
    assignedTo: 'user_emp_05',
    status: 'finished',
    urgency: 'high',
    deadline: '2026-09-14T18:00:00.000Z',
    createdAt: '2026-09-08T10:00:00.000Z',
    startedAt: '2026-09-08T12:00:00.000Z',
    submittedAt: '2026-09-12T17:00:00.000Z',
    approvedAt: '2026-09-13T11:00:00.000Z',
    finishedAt: '2026-09-13T11:00:00.000Z',
    attachments: [],
    comments: [],
    activity: [
      {
        id: 'act_022',
        userId: 'user_mgr_01',
        userName: 'Amit Verma',
        action: 'TASK_FINISHED',
        message: 'Task completed successfully.',
        timestamp: '2026-09-13T11:00:00.000Z'
      }
    ]
  },
  {
    id: 'task_010',
    title: 'Cred Pay — Credit Score Awareness Carousel (8 Slides)',
    description: 'High engagement educational carousel graphics for Instagram and LinkedIn with clean typography and custom 3D coin illustrations.',
    type: 'graphic_design',
    createdBy: 'user_mgr_02',
    managerId: 'user_mgr_02',
    assignedTo: 'user_emp_04',
    status: 'in_progress',
    urgency: 'low',
    deadline: '2026-09-22T18:00:00.000Z',
    createdAt: '2026-09-15T15:00:00.000Z',
    startedAt: '2026-09-16T11:00:00.000Z',
    submittedAt: null,
    approvedAt: null,
    finishedAt: null,
    attachments: [],
    comments: [],
    activity: [
      {
        id: 'act_023',
        userId: 'user_mgr_02',
        userName: 'Neha Kapoor',
        action: 'TASK_CREATED',
        message: 'Task created.',
        timestamp: '2026-09-15T15:00:00.000Z'
      },
      {
        id: 'act_024',
        userId: 'user_emp_04',
        userName: 'Ananya Roy',
        action: 'TASK_STARTED',
        message: 'Ananya started carousel layouts.',
        timestamp: '2026-09-16T11:00:00.000Z'
      }
    ]
  }
];

const seedNotifications = [
  {
    id: 'notif_001',
    recipientId: 'user_mgr_01',
    type: 'TASK_SUBMITTED',
    title: 'New Task Submission',
    message: 'Rahul Patel submitted "Apple Music Spotlight — Artist Interview Quick Cut" for approval.',
    taskId: 'task_008',
    read: false,
    createdAt: '2026-09-16T17:00:00.000Z'
  },
  {
    id: 'notif_002',
    recipientId: 'user_mgr_02',
    type: 'TASK_SUBMITTED',
    title: 'Approval Requested',
    message: 'Priya Shah submitted "Aura Fintech — Mobile App Launch Key Visuals" for approval.',
    taskId: 'task_002',
    read: false,
    createdAt: '2026-09-16T15:30:00.000Z'
  },
  {
    id: 'notif_003',
    recipientId: 'user_emp_05',
    type: 'CHANGES_REQUESTED',
    title: 'Changes Requested',
    message: 'Amit Verma requested changes on "CyberVibe — 3D Logo Reveal": Tone down bloom.',
    taskId: 'task_003',
    read: false,
    createdAt: '2026-09-15T18:00:00.000Z'
  },
  {
    id: 'notif_004',
    recipientId: 'user_emp_01',
    type: 'TASK_ASSIGNED',
    title: 'New Task Assigned',
    message: 'Amit Verma assigned you "Nike Autumn Campaign — 30s Dynamic Reel".',
    taskId: 'task_001',
    read: true,
    createdAt: '2026-09-15T09:00:00.000Z'
  },
  {
    id: 'notif_005',
    recipientId: 'user_owner_01',
    type: 'TASK_FINISHED',
    title: 'Milestone Completed',
    message: 'Spotify India Podcast Art was successfully approved and completed.',
    taskId: 'task_004',
    read: true,
    createdAt: '2026-09-15T10:30:00.000Z'
  }
];

module.exports = {
  seedUsers,
  seedTasks,
  seedNotifications
};
