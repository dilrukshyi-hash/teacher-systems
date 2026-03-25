const DB_NAME = 'EduManageDB';
const DB_VERSION = 3; // Incremented for new schemas

const SMS = (function() {
    let db = null;
    let currentUser = null;

    // --- DB Engine ---
    function initDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            
            request.onerror = (e) => reject(e.target.error);
            
            request.onupgradeneeded = (e) => {
                const database = e.target.result;
                if (!database.objectStoreNames.contains('users')) {
                    database.createObjectStore('users', { keyPath: 'username' });
                }
                if (!database.objectStoreNames.contains('students')) {
                    database.createObjectStore('students', { keyPath: 'id', autoIncrement: true });
                } else {
                    // Update schema internally if needed
                }
                if (!database.objectStoreNames.contains('teachers')) {
                    database.createObjectStore('teachers', { keyPath: 'id', autoIncrement: true });
                }
                if (!database.objectStoreNames.contains('classes')) {
                    database.createObjectStore('classes', { keyPath: 'id', autoIncrement: true });
                }
                if (!database.objectStoreNames.contains('assignments')) {
                    const assignStore = database.createObjectStore('assignments', { keyPath: 'id', autoIncrement: true });
                    assignStore.createIndex('classId', 'classId', { unique: false });
                    assignStore.createIndex('studentId', 'studentId', { unique: true });
                }
                if (!database.objectStoreNames.contains('activity_logs')) {
                    database.createObjectStore('activity_logs', { keyPath: 'id', autoIncrement: true });
                }
                if (!database.objectStoreNames.contains('attendance')) {
                    const attStore = database.createObjectStore('attendance', { keyPath: 'id', autoIncrement: true });
                    attStore.createIndex('date_class', ['date', 'classId'], { unique: false });
                }
            };
            
            request.onsuccess = async (e) => {
                db = e.target.result;
                await ensureAdminExists();
                resolve(db);
            };
        });
    }

    async function ensureAdminExists() {
        const admin = await DB.get('users', 'admin');
        if (!admin) {
            await DB.add('users', {
                username: 'admin',
                password: 'admin',
                role: 'admin',
                name: 'System Administrator',
                email: 'admin@school.lk',
                created: new Date().toISOString()
            });
            await logActivity('System Initialization', 'Admin account generated');
            console.log("Default admin created: admin/admin");
        }
    }

    async function logActivity(action, details) {
        try {
            await DB.add('activity_logs', {
                user: currentUser ? currentUser.username : 'system',
                action,
                details,
                timestamp: new Date().toISOString()
            });
        } catch(e) {}
    }

    const DB = {
        getStore(storeName, mode) {
            return db.transaction(storeName, mode).objectStore(storeName);
        },
        add(storeName, data) {
            return new Promise((resolve, reject) => {
                const req = DB.getStore(storeName, 'readwrite').add(data);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
        },
        put(storeName, data) {
            return new Promise((resolve, reject) => {
                const req = DB.getStore(storeName, 'readwrite').put(data);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
        },
        getAll(storeName) {
            return new Promise((resolve, reject) => {
                const req = DB.getStore(storeName, 'readonly').getAll();
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
        },
        get(storeName, key) {
            return new Promise((resolve, reject) => {
                const req = DB.getStore(storeName, 'readonly').get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
        },
        delete(storeName, key) {
            return new Promise((resolve, reject) => {
                const req = DB.getStore(storeName, 'readwrite').delete(key);
                req.onsuccess = () => resolve();
                req.onerror = () => reject(req.error);
            });
        },
        getByIndex(storeName, indexName, key) {
            return new Promise((resolve, reject) => {
                const req = DB.getStore(storeName, 'readonly').index(indexName).getAll(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
        }
    };

    // --- Authentication ---
    async function login(username, password) {
        const user = await DB.get('users', username);
        if (user && user.password === password) {
            currentUser = user;
            sessionStorage.setItem('edumanage_user', JSON.stringify(user));
            await logActivity('Login', `User "${username}" logged in`);
            return true;
        }
        return false;
    }

    async function logout() {
        await logActivity('Logout', `User "${currentUser.username}" logged out`);
        sessionStorage.removeItem('edumanage_user');
        currentUser = null;
        window.location.reload();
    }

    function checkSession() {
        const session = sessionStorage.getItem('edumanage_user');
        if (session) {
            currentUser = JSON.parse(session);
            return true;
        }
        return false;
    }

    // --- UI Helpers ---
    const UI = {
        showToast(msg, type = 'success', title = '') {
            const toast = document.getElementById('toast');
            const msgEl = document.getElementById('toastMessage');
            const titleEl = document.getElementById('toastTitle');
            const icon = document.getElementById('toastIcon');
            
            msgEl.textContent = msg;
            titleEl.textContent = title || (type === 'success' ? 'Success' : 'Error');
            
            icon.className = type === 'success' ? 'fas fa-check-circle text-green-400 text-2xl' : 'fas fa-exclamation-circle text-red-400 text-2xl';
            toast.className = `fixed bottom-6 right-6 flex items-center space-x-3 glass-panel border-l-4 ${type === 'success' ? 'border-l-green-500' : 'border-l-red-500'} text-white px-5 py-4 rounded-xl shadow-2xl transform translate-y-20 opacity-0 transition-all duration-300 z-[110]`;
            
            toast.style.display = 'flex';
            setTimeout(() => {
                toast.classList.remove('opacity-0', 'translate-y-20');
            }, 10);

            setTimeout(() => {
                toast.classList.add('opacity-0', 'translate-y-20');
                setTimeout(() => { toast.style.display = 'none'; }, 300);
            }, 3000);
        },
        
        openModal(title, bodyHTML, onSave, saveText = 'Save Details', icon = 'fas fa-plus') {
            document.getElementById('modalTitle').innerHTML = `<div class="bg-app-bg p-2 rounded-lg border border-app-border mr-3"><i class="${icon} text-blue-400 text-sm"></i></div> ${title}`;
            document.getElementById('modalBody').innerHTML = bodyHTML;
            
            const overlay = document.getElementById('modalOverlay');
            const container = document.getElementById('modalContainer');
            
            overlay.classList.remove('hidden');
            overlay.style.display = 'flex';
            
            let btn = document.getElementById('modalActionBtn');
            let newBtn = btn.cloneNode(true);
            btn.parentNode.replaceChild(newBtn, btn);
            newBtn.textContent = saveText;
            
            if(onSave){
                newBtn.classList.remove('hidden');
                newBtn.onclick = async () => {
                    const form = document.getElementById('modalForm');
                    if(form && !form.checkValidity()) {
                        form.reportValidity();
                        return;
                    }
                    await onSave();
                };
            } else {
                newBtn.classList.add('hidden');
            }

            setTimeout(() => {
                overlay.classList.remove('opacity-0');
                container.classList.remove('scale-95');
                container.classList.add('scale-100');
            }, 10);
        },
        
        closeModal() {
            const overlay = document.getElementById('modalOverlay');
            const container = document.getElementById('modalContainer');
            
            overlay.classList.add('opacity-0');
            container.classList.remove('scale-100');
            container.classList.add('scale-95');
            
            setTimeout(() => {
                overlay.classList.add('hidden');
                overlay.style.display = 'none';
            }, 300);
        },

        buildSidebar() {
            const nav = document.getElementById('sidebarNav');
            const bNav = document.getElementById('mobileBottomNav');
            if(nav) nav.innerHTML = '';
            if(bNav) bNav.innerHTML = '';
            
            const links = [
                { id: 'dashboard', icon: 'fa-chart-pie hover:text-blue-400', text: 'Home', roles: ['admin', 'teacher', 'student'], bottom: true },
                { id: 'students', icon: 'fa-user-graduate text-purple-400', text: 'Students', roles: ['admin', 'teacher'], bottom: true },
                { id: 'teachers', icon: 'fa-chalkboard-teacher text-green-400', text: 'Teachers', roles: ['admin'], bottom: false },
                { id: 'classes', icon: 'fa-school text-orange-400', text: 'Classes', roles: ['admin'], bottom: !!(currentUser && currentUser.role === 'admin') },
                { id: 'attendance', icon: 'fa-check-square text-emerald-400', text: 'Check', roles: ['admin', 'teacher'], bottom: !!(currentUser && currentUser.role === 'teacher') },
                { id: 'assign', icon: 'fa-clipboard-list text-pink-400', text: 'Assign', roles: ['admin', 'teacher'], bottom: false },
                { id: 'users', icon: 'fa-users text-indigo-400', text: 'Accounts', roles: ['admin'], bottom: false },
                { id: 'logs', icon: 'fa-list-alt text-gray-400', text: 'Logs', roles: ['admin'], bottom: false },
                { id: 'profile', icon: 'fa-cog text-blue-400', text: 'Profile', roles: ['admin', 'teacher', 'student'], bottom: true }
            ];

            const allowed = links.filter(l => l.roles.includes(currentUser.role));
            
            // Build Sidebar
            allowed.forEach((link, idx) => {
                const a = document.createElement('a');
                a.href = '#';
                a.className = `sidebar-link block transition-all mb-1 ${link.id === 'dashboard' ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-lg shadow-blue-500/20' : 'text-gray-400 hover:bg-gray-800 hover:text-white border border-transparent hover:border-gray-700'} flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold`;
                a.dataset.id = link.id;
                
                let iconClass = link.icon;
                if(link.id === 'dashboard') {
                    iconClass = "fa-chart-pie text-white";
                }
                
                a.innerHTML = `<i class="fas ${iconClass} w-5 text-center transition-colors"></i><span>${link.text === 'Home' ? 'Dashboard' : link.text === 'Check' ? 'Attendance' : link.text === 'Profile' ? 'My Profile' : link.text}</span>`;
                a.onclick = (e) => {
                    e.preventDefault();
                    UI.setActiveNav(link.id);
                    Views[link.id]();
                    if (window.innerWidth < 768 && typeof toggleSidebar === 'function') {
                        const sidebar = document.getElementById('sidebar');
                        if (!sidebar.classList.contains('-translate-x-full')) toggleSidebar();
                    }
                };
                if(nav) nav.appendChild(a);
            });

            // Build Bottom Nav (Max 4-5 items)
            const bottomLinks = allowed.filter(l => l.bottom).slice(0, 5);
            bottomLinks.forEach((link) => {
                const btn = document.createElement('button');
                btn.className = `bottom-link flex flex-col items-center justify-center w-full h-full text-gray-400 hover:text-white transition-colors relative group`;
                btn.dataset.id = link.id;
                
                let iconClass = link.icon.split(' ')[0];
                let isDash = link.id === 'dashboard';
                
                btn.innerHTML = `
                    <div class="relative ${isDash ? 'text-blue-400' : ''} transition-transform duration-300 group-hover:-translate-y-1">
                        <i class="fas ${iconClass} text-xl mb-1 mt-1 block"></i>
                        <span class="text-[9px] font-bold tracking-widest uppercase ${isDash ? 'text-white' : ''}">${link.text}</span>
                    </div>
                    ${isDash ? '<div class="absolute -bottom-2 w-1 h-1 rounded-full bg-blue-500"></div>' : '<div class="absolute -bottom-2 w-1 h-1 rounded-full bg-blue-500 opacity-0 transition-opacity dropdot"></div>'}
                `;
                
                if (isDash) btn.classList.add('active-bottom');

                btn.onclick = () => {
                    UI.setActiveNav(link.id);
                    Views[link.id]();
                };
                if(bNav) bNav.appendChild(btn);
            });
        },
        
        setActiveNav: (activeId) => {
            // Update Sidebar
            const nav = document.getElementById('sidebarNav');
            if(nav) {
                Array.from(nav.children).forEach(c => {
                    const lId = c.dataset.id;
                    const cIcn = c.querySelector('i');
                    if(lId === activeId) {
                        c.className = 'sidebar-link block flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all mb-1 bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-lg shadow-blue-500/20';
                        cIcn.className = `fas ${cIcn.className.split(' ')[1]} text-white w-5 text-center`;
                    } else {
                        c.className = 'sidebar-link block flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all mb-1 text-gray-400 hover:bg-gray-800 hover:text-white border border-transparent hover:border-gray-700';
                        // restore icon class from original wait, let's just make it gray
                        cIcn.className = `fas ${cIcn.className.split(' ')[1]} text-gray-400 w-5 text-center transition-colors group-hover:text-white`;
                    }
                });
            }
            
            // Update Bottom Nav
            const bNav = document.getElementById('mobileBottomNav');
            if(bNav) {
                Array.from(bNav.children).forEach(btn => {
                    const lId = btn.dataset.id;
                    const inner = btn.querySelector('div');
                    const text = btn.querySelector('span');
                    const icon = btn.querySelector('i');
                    const dot = btn.querySelector('.dropdot') || btn.lastElementChild;
                    
                    if(lId === activeId) {
                        btn.classList.add('active-bottom');
                        inner.classList.add('text-blue-400');
                        text.classList.add('text-white');
                        text.classList.remove('text-gray-400');
                        dot.classList.remove('opacity-0');
                    } else {
                        btn.classList.remove('active-bottom');
                        inner.classList.remove('text-blue-400');
                        text.classList.remove('text-white');
                        dot.classList.add('opacity-0');
                    }
                });
            }
        }
    };

    const Helpers = {
        formatDate: (dateStr) => {
            if(!dateStr) return '';
            const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
            const d = new Date(dateStr);
            return isNaN(d) ? dateStr : d.toLocaleDateString('en-US', options);
        },
        timeAgo: (dateStr) => {
            const date = new Date(dateStr);
            const seconds = Math.floor((new Date() - date) / 1000);
            let interval = seconds / 31536000;
            if (interval > 1) return Math.floor(interval) + " years ago";
            interval = seconds / 2592000;
            if (interval > 1) return Math.floor(interval) + " months ago";
            interval = seconds / 86400;
            if (interval > 1) return Math.floor(interval) + " days ago";
            interval = seconds / 3600;
            if (interval > 1) return Math.floor(interval) + " hours ago";
            interval = seconds / 60;
            if (interval > 1) return Math.floor(interval) + " mins ago";
            return "just now";
        }
    };

    // --- Views ---
    const Views = {
        dashboard: async () => {
            const m = document.getElementById('mainContent');
            if(currentUser.role === 'admin') {
                const [students, teachers, classes, users, logs] = await Promise.all([
                    DB.getAll('students'), DB.getAll('teachers'), DB.getAll('classes'), DB.getAll('users'), DB.getAll('activity_logs')
                ]);
                
                const recentLogs = logs.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 5);

                m.innerHTML = `
                    <div class="fade-in">
                        <h2 class="text-3xl font-bold text-white mb-1 flex items-center">
                            <span class="text-2xl mr-2">👋</span> Welcome back, ${currentUser.name}!
                        </h2>
                        <p class="text-sm border-b border-app-border pb-6 mb-6 text-gray-500">${Helpers.formatDate(new Date())}</p>
                        
                        <!-- Top Cards -->
                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
                            <!-- Card 1 -->
                            <div class="glass-panel p-6 rounded-2xl flex flex-col justify-between relative overflow-hidden group">
                                <div class="absolute -right-4 -top-4 w-24 h-24 bg-blue-500/10 rounded-full group-hover:bg-blue-500/20 transition-colors"></div>
                                <div class="flex justify-between items-start mb-6">
                                    <div class="w-10 h-10 rounded-lg bg-blue-900/50 flex items-center justify-center text-xl text-blue-400 border border-blue-800"><i class="fas fa-user-graduate"></i></div>
                                    <span class="text-[10px] font-bold tracking-widest text-blue-500 uppercase bg-blue-500/10 px-2 py-1 rounded">Students</span>
                                </div>
                                <div>
                                    <h3 class="text-4xl font-bold text-white mb-1">${students.length}</h3>
                                    <p class="text-xs text-gray-500 font-medium">Total enrolled</p>
                                </div>
                            </div>
                            
                            <!-- Card 2 -->
                            <div class="glass-panel p-6 rounded-2xl flex flex-col justify-between relative overflow-hidden group">
                                <div class="absolute -right-4 -top-4 w-24 h-24 bg-purple-500/10 rounded-full group-hover:bg-purple-500/20 transition-colors"></div>
                                <div class="flex justify-between items-start mb-6">
                                    <div class="w-10 h-10 rounded-lg bg-purple-900/50 flex items-center justify-center text-xl text-purple-400 border border-purple-800"><i class="fas fa-chalkboard-teacher"></i></div>
                                    <span class="text-[10px] font-bold tracking-widest text-purple-500 uppercase bg-purple-500/10 px-2 py-1 rounded">Teachers</span>
                                </div>
                                <div>
                                    <h3 class="text-4xl font-bold text-white mb-1">${teachers.length}</h3>
                                    <p class="text-xs text-gray-500 font-medium">Staff members</p>
                                </div>
                            </div>
                            
                            <!-- Card 3 -->
                            <div class="glass-panel p-6 rounded-2xl flex flex-col justify-between relative overflow-hidden group">
                                <div class="absolute -right-4 -top-4 w-24 h-24 bg-emerald-500/10 rounded-full group-hover:bg-emerald-500/20 transition-colors"></div>
                                <div class="flex justify-between items-start mb-6">
                                    <div class="w-10 h-10 rounded-lg bg-emerald-900/50 flex items-center justify-center text-xl text-emerald-400 border border-emerald-800"><i class="fas fa-school"></i></div>
                                    <span class="text-[10px] font-bold tracking-widest text-emerald-500 uppercase bg-emerald-500/10 px-2 py-1 rounded">Classes</span>
                                </div>
                                <div>
                                    <h3 class="text-4xl font-bold text-white mb-1">${classes.length}</h3>
                                    <p class="text-xs text-gray-500 font-medium">Active classes</p>
                                </div>
                            </div>

                            <!-- Card 4 -->
                            <div class="glass-panel p-6 rounded-2xl flex flex-col justify-between relative overflow-hidden group">
                                <div class="absolute -right-4 -top-4 w-24 h-24 bg-orange-500/10 rounded-full group-hover:bg-orange-500/20 transition-colors"></div>
                                <div class="flex justify-between items-start mb-6">
                                    <div class="w-10 h-10 rounded-lg bg-orange-900/50 flex items-center justify-center text-xl text-orange-400 border border-orange-800"><i class="fas fa-users"></i></div>
                                    <span class="text-[10px] font-bold tracking-widest text-orange-500 uppercase bg-orange-500/10 px-2 py-1 rounded">Users</span>
                                </div>
                                <div>
                                    <h3 class="text-4xl font-bold text-white mb-1">${users.length}</h3>
                                    <p class="text-xs text-gray-500 font-medium">System accounts</p>
                                </div>
                            </div>
                        </div>

                        <!-- Bottom Grid -->
                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            <!-- Graph Placeholder -->
                            <div class="lg:col-span-2 glass-panel p-6 rounded-2xl">
                                <div class="flex justify-between items-center mb-6">
                                    <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fas fa-chart-line text-blue-500"></i> Student Enrollment</h3>
                                    <span class="text-xs text-gray-500">Last 6 months</span>
                                </div>
                                <div class="h-48 flex items-end justify-between px-4 pb-2 relative">
                                    <!-- Fake Graph Bars -->
                                    <div class="w-full border-b border-app-border absolute bottom-8 left-0 flex justify-between px-6 text-[10px] text-gray-500 font-mono">
                                        <span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span><span>Jan</span><span>Feb</span>
                                    </div>
                                    <div class="w-full absolute bottom-12 flex justify-between px-8 text-xs text-gray-600 font-bold">
                                        <span>0</span><span>0</span><span>0</span><span>0</span><span>0</span><span>0</span>
                                    </div>
                                </div>
                            </div>
                            
                            <!-- Activity -->
                            <div class="glass-panel p-6 rounded-2xl flex flex-col">
                                <div class="flex justify-between items-center mb-6">
                                    <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fas fa-history text-orange-400"></i> Recent Activity</h3>
                                    <button class="text-xs bg-app-bg border border-app-border hover:bg-white/5 transition-colors px-3 py-1 rounded">View All</button>
                                </div>
                                <div class="flex-1 overflow-auto space-y-4">
                                    ${recentLogs.map(l => `
                                        <div class="flex items-start space-x-3 text-sm">
                                            <div class="mt-0.5"><i class="fas fa-key text-orange-400 text-xs shadow-lg"></i></div>
                                            <div>
                                                <p class="text-gray-300 font-semibold leading-tight">${l.action}: ${l.details}</p>
                                                <p class="text-[10px] text-blue-500 tracking-wider font-mono mt-0.5">${Helpers.timeAgo(l.timestamp)} &middot; by ${l.user}</p>
                                            </div>
                                        </div>
                                    `).join('') || '<p class="text-xs text-center text-gray-500">No recent activity.</p>'}
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                m.innerHTML = `<div class="glass-panel p-8 rounded-2xl text-center fade-in">
                    <h2 class="text-2xl font-bold text-white mb-2">Welcome to EduManage, ${currentUser.name}!</h2>
                    <p class="text-gray-500 text-sm">System capabilities are customized for your role (${currentUser.role}).</p>
                </div>`;
            }
        },

        profile: async () => {
            const m = document.getElementById('mainContent');
            const createdDate = currentUser.created ? new Date(currentUser.created).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'}) : 'N/A';
            
            m.innerHTML = `
                <div class="fade-in max-w-5xl">
                    <h2 class="text-2xl font-bold text-white mb-1 flex items-center gap-2">
                        <i class="fas fa-cog text-gray-400"></i> My Profile
                    </h2>
                    <p class="text-sm text-gray-500 mb-6">View and update your account</p>

                    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <!-- ID Card -->
                        <div class="glass-panel p-8 rounded-2xl flex flex-col items-center justify-center border-t-4 border-t-blue-500 text-center h-full">
                            <div class="w-24 h-24 rounded-2xl bg-gradient-to-br from-red-400 to-orange-500 flex items-center justify-center text-3xl text-white font-bold shadow-2xl mb-4 border-4 border-app-bg shrink-0">
                                ${currentUser.name.charAt(0)}
                            </div>
                            <h3 class="text-xl font-bold text-white">${currentUser.name}</h3>
                            <p class="text-sm text-gray-500 mb-2">@${currentUser.username}</p>
                            <span class="text-[10px] uppercase font-bold tracking-widest ${currentUser.role==='admin'?'text-red-400':'text-blue-400'} border ${currentUser.role==='admin'?'border-red-900/50 bg-red-500/10':'border-blue-900/50 bg-blue-500/10'} px-2 py-0.5 rounded mb-4">${currentUser.role}</span>
                            
                            <p class="text-xs text-gray-400 mb-8"><i class="fas fa-envelope mr-1"></i> ${currentUser.email || 'No email set'}</p>
                            
                            <div class="w-full border-t border-app-border pt-4">
                                <p class="text-[10px] text-gray-600 uppercase tracking-widest">Account created</p>
                                <p class="text-sm text-gray-300 font-medium">${createdDate}</p>
                            </div>
                        </div>

                        <!-- Update Forms -->
                        <div class="md:col-span-2 flex flex-col gap-6">
                            
                            <!-- Update Info -->
                            <div class="glass-panel p-6 rounded-2xl">
                                <h3 class="text-sm font-bold text-white flex items-center gap-2 mb-6"><i class="fas fa-pencil-alt text-orange-400"></i> Update Info</h3>
                                <div class="grid grid-cols-2 gap-4 mb-4">
                                    <div>
                                        <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">Full Name</label>
                                        <input type="text" value="${currentUser.name}" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg">
                                    </div>
                                    <div>
                                        <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">Email</label>
                                        <input type="email" value="${currentUser.email || ''}" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg">
                                    </div>
                                </div>
                                <button class="bg-gradient-to-r from-blue-600 to-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg hover:shadow-lg transition flex items-center gap-2"><i class="fas fa-save"></i> Update Profile</button>
                            </div>

                            <!-- Change Password -->
                            <div class="glass-panel p-6 rounded-2xl">
                                <h3 class="text-sm font-bold text-white flex items-center gap-2 mb-6"><i class="fas fa-lock text-orange-400"></i> Change Password</h3>
                                <div class="grid grid-cols-2 gap-4 mb-4">
                                    <div>
                                        <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">Current Password</label>
                                        <input type="password" placeholder="Enter current password" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg">
                                    </div>
                                    <div>
                                        <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">New Password</label>
                                        <input type="password" placeholder="Min. 6 characters" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg">
                                    </div>
                                    <div class="col-span-2">
                                        <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">Confirm New Password</label>
                                        <input type="password" placeholder="Repeat new password" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg">
                                    </div>
                                </div>
                                <button class="bg-gradient-to-r from-orange-500 to-orange-600 text-white text-xs font-bold px-4 py-2 rounded-lg hover:shadow-lg transition flex items-center gap-2"><i class="fas fa-key"></i> Change Password</button>
                            </div>

                        </div>
                    </div>
                </div>
            `;
        },

        students: async () => {
            const m = document.getElementById('mainContent');
            const list = await DB.getAll('students');
            
            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl">
                    <div class="p-5 border-b border-app-border flex justify-between items-center bg-app-bg/50">
                        <div class="relative w-72">
                            <i class="fas fa-search absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500"></i>
                            <input type="text" placeholder="Search students..." class="w-full pl-9 py-2 bg-app-bg border border-app-border rounded-lg text-sm focus:border-blue-500 placeholder-gray-600 text-white" onkeyup="SMS.Helpers.filterTable(this, 'studentTable')">
                        </div>
                        <button onclick="SMS.Actions.addStudentModal()" class="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center shadow-lg shadow-blue-600/20">
                            <i class="fas fa-plus mr-2"></i> Add New Student
                        </button>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse whitespace-nowrap" id="studentTable">
                            <thead>
                                <tr class="bg-app-bg/80 text-gray-500 text-[10px] uppercase tracking-widest font-bold">
                                    <th class="px-6 py-4">ID</th>
                                    <th class="px-6 py-4">Student Name</th>
                                    <th class="px-6 py-4">Status</th>
                                    <th class="px-6 py-4">Guardian</th>
                                    <th class="px-6 py-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-app-border text-sm">
            `;
            
            if (list.length === 0) {
                html += `<tr><td colspan="5" class="px-6 py-12 text-center text-gray-600"><div class="text-4xl mb-3"><i class="fas fa-folder-open"></i></div>No students completely found.</td></tr>`;
            } else {
                list.forEach(s => {
                    const fullName = s.firstName && s.lastName ? `${s.firstName} ${s.lastName}` : s.name;
                    html += `
                        <tr class="hover:bg-white/5 transition border-t border-app-border group">
                            <td class="px-6 py-4 text-gray-500 font-mono text-xs">#${String(s.id).padStart(4, '0')}</td>
                            <td class="px-6 py-4">
                                <div class="font-bold text-white group-hover:text-blue-400 transition-colors">${fullName}</div>
                                <div class="text-[10px] text-gray-500">${s.email || '-'}</div>
                            </td>
                            <td class="px-6 py-4"><span class="bg-emerald-500/10 text-emerald-400 text-[10px] font-bold px-2 py-1 rounded border border-emerald-900/50">${s.status || 'Active'}</span></td>
                            <td class="px-6 py-4 text-gray-400">
                                <div>${s.guardianName || '-'}</div>
                                <div class="text-xs text-gray-600">${s.guardianPhone || '-'}</div>
                            </td>
                            <td class="px-6 py-4 text-right space-x-2">
                                <button onclick="SMS.Actions.deleteStudent(${s.id})" class="text-gray-500 hover:text-red-400 hover:bg-red-900/20 w-8 h-8 rounded border border-transparent hover:border-red-900/50 inline-flex items-center justify-center transition"><i class="fas fa-trash"></i></button>
                            </td>
                        </tr>
                    `;
                });
            }
            html += `</tbody></table></div></div>`;
            m.innerHTML = html;
        },

        users: async () => {
            const m = document.getElementById('mainContent');
            const list = await DB.getAll('users');
            
            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl">
                    <div class="p-5 border-b border-app-border flex justify-between items-center bg-app-bg/50">
                        <h3 class="text-sm font-bold text-white flex gap-2 items-center"><i class="fas fa-users text-indigo-500"></i> System Accounts</h3>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse whitespace-nowrap">
                            <thead>
                                <tr class="bg-app-bg/80 text-gray-500 text-[10px] uppercase tracking-widest font-bold">
                                    <th class="px-6 py-4">Username</th>
                                    <th class="px-6 py-4">Name</th>
                                    <th class="px-6 py-4">Role</th>
                                    <th class="px-6 py-4">Actions</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-app-border text-sm">
            `;
            list.forEach(t => {
                const roleColors = {
                    'admin': 'text-red-400 bg-red-500/10 border-red-900/50',
                    'teacher': 'text-purple-400 bg-purple-500/10 border-purple-900/50',
                    'student': 'text-blue-400 bg-blue-500/10 border-blue-900/50'
                };
                const rc = roleColors[t.role] || 'text-gray-400';
                html += `
                    <tr class="hover:bg-white/5 transition">
                        <td class="px-6 py-4 font-bold text-white">@${t.username}</td>
                        <td class="px-6 py-4 text-gray-300">
                            <div>${t.name}</div>
                            <div class="text-[10px] text-gray-500">${t.email || '-'}</div>
                        </td>
                        <td class="px-6 py-4"><span class="${rc} text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider">${t.role}</span></td>
                        <td class="px-6 py-4">
                            ${t.username !== 'admin' ? `<button onclick="alert('Delete user logic')" class="text-xs text-red-500 hover:text-red-400 transition">Delete</button>` : ''}
                        </td>
                    </tr>
                `;
            });
            html += `</tbody></table></div></div>`;
            m.innerHTML = html;
        },

        // Adding modules
        teachers: async () => {
            const m = document.getElementById('mainContent');
            const list = await DB.getAll('teachers');
            
            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl">
                    <div class="p-5 border-b border-app-border flex justify-between items-center bg-app-bg/50">
                        <div class="relative w-72">
                            <i class="fas fa-search absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500"></i>
                            <input type="text" placeholder="Search teachers..." class="w-full pl-9 py-2 bg-app-bg border border-app-border rounded-lg text-sm focus:border-purple-500 placeholder-gray-600 text-white" onkeyup="SMS.Helpers.filterTable(this, 'teacherTable')">
                        </div>
                        <button onclick="SMS.Actions.addTeacherModal()" class="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center shadow-lg shadow-purple-600/20">
                            <i class="fas fa-plus mr-2"></i> Add Teacher
                        </button>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse whitespace-nowrap" id="teacherTable">
                            <thead>
                                <tr class="bg-app-bg/80 text-gray-500 text-[10px] uppercase tracking-widest font-bold">
                                    <th class="px-6 py-4">ID</th>
                                    <th class="px-6 py-4">Teacher Name</th>
                                    <th class="px-6 py-4">Subject</th>
                                    <th class="px-6 py-4">Contact</th>
                                    <th class="px-6 py-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-app-border text-sm">
            `;
            
            if (list.length === 0) {
                html += `<tr><td colspan="5" class="px-6 py-12 text-center text-gray-600"><div class="text-4xl mb-3"><i class="fas fa-chalkboard-teacher text-gray-700"></i></div>No teachers found.</td></tr>`;
            } else {
                list.forEach(t => {
                    html += `
                        <tr class="hover:bg-white/5 transition border-t border-app-border group">
                            <td class="px-6 py-4 text-gray-500 font-mono text-xs">#${String(t.id).padStart(4, '0')}</td>
                            <td class="px-6 py-4 font-bold text-white group-hover:text-purple-400 transition-colors">${t.name}</td>
                            <td class="px-6 py-4"><span class="bg-purple-500/10 text-purple-400 text-[10px] font-bold px-2 py-1 rounded border border-purple-900/50">${t.subject}</span></td>
                            <td class="px-6 py-4 text-gray-400 font-mono text-xs">${t.phone || '-'}</td>
                            <td class="px-6 py-4 text-right space-x-2">
                                <button onclick="SMS.Actions.deleteTeacher(${t.id})" class="text-gray-500 hover:text-red-400 hover:bg-red-900/20 w-8 h-8 rounded border border-transparent hover:border-red-900/50 inline-flex items-center justify-center transition"><i class="fas fa-trash"></i></button>
                            </td>
                        </tr>
                    `;
                });
            }
            html += `</tbody></table></div></div>`;
            m.innerHTML = html;
        },

        classes: async () => {
            const m = document.getElementById('mainContent');
            const classes = await DB.getAll('classes');
            const teachers = await DB.getAll('teachers');
            
            const teacherMap = {};
            teachers.forEach(t => teacherMap[t.id] = t.name);

            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl">
                    <div class="p-5 border-b border-app-border flex justify-between items-center bg-app-bg/50">
                        <div class="relative w-72">
                            <i class="fas fa-search absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500"></i>
                            <input type="text" placeholder="Search classes..." class="w-full pl-9 py-2 bg-app-bg border border-app-border rounded-lg text-sm focus:border-emerald-500 placeholder-gray-600 text-white" onkeyup="SMS.Helpers.filterTable(this, 'classTable')">
                        </div>
                        <button onclick="SMS.Actions.addClassModal()" class="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center shadow-lg shadow-emerald-600/20">
                            <i class="fas fa-plus mr-2"></i> Add Class
                        </button>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse whitespace-nowrap" id="classTable">
                            <thead>
                                <tr class="bg-app-bg/80 text-gray-500 text-[10px] uppercase tracking-widest font-bold">
                                    <th class="px-6 py-4">ID</th>
                                    <th class="px-6 py-4">Class Name</th>
                                    <th class="px-6 py-4">Grade</th>
                                    <th class="px-6 py-4">Class Teacher</th>
                                    <th class="px-6 py-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-app-border text-sm">
            `;
            
            if (classes.length === 0) {
                html += `<tr><td colspan="5" class="px-6 py-12 text-center text-gray-600"><div class="text-4xl mb-3"><i class="fas fa-school text-gray-700"></i></div>No classes found.</td></tr>`;
            } else {
                classes.forEach(c => {
                    const tName = teacherMap[c.teacherId] || '<span class="text-red-400 italic">Unassigned</span>';
                    html += `
                        <tr class="hover:bg-white/5 transition border-t border-app-border group">
                            <td class="px-6 py-4 text-gray-500 font-mono text-xs">#${String(c.id).padStart(4, '0')}</td>
                            <td class="px-6 py-4 font-bold text-white group-hover:text-emerald-400 transition-colors">${c.name}</td>
                            <td class="px-6 py-4"><span class="bg-slate-800 text-gray-300 text-[10px] font-bold px-2 py-1 rounded border border-slate-700">Grade ${c.grade}</span></td>
                            <td class="px-6 py-4 text-gray-300 flex items-center"><i class="fas fa-user-circle text-gray-600 mr-2"></i> ${tName}</td>
                            <td class="px-6 py-4 text-right space-x-2">
                                <button onclick="SMS.Actions.deleteClass(${c.id})" class="text-gray-500 hover:text-red-400 hover:bg-red-900/20 w-8 h-8 rounded border border-transparent hover:border-red-900/50 inline-flex items-center justify-center transition"><i class="fas fa-trash"></i></button>
                            </td>
                        </tr>
                    `;
                });
            }
            html += `</tbody></table></div></div>`;
            m.innerHTML = html;
        },
        assign: async () => {
            const m = document.getElementById('mainContent');
            const classes = await DB.getAll('classes');
            
            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl p-6 mb-6">
                    <h3 class="text-lg font-bold text-white mb-4 flex items-center"><i class="fas fa-clipboard-list text-pink-500 mr-2"></i> Assign Students to Class</h3>
                    <div class="max-w-xl">
                        <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Select a Class</label>
                        <select id="assignClassSelect" onchange="SMS.Views.renderAssignView(this.value)" class="w-full px-4 py-3 bg-[rgba(15,23,42,0.6)] border border-app-border rounded-lg text-sm text-white focus:border-cyan-500 outline-none transition-colors">
                            <option value="">-- Choose Class --</option>
                            ${classes.map(c => `<option value="${c.id}">${c.name} (Grade ${c.grade})</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div id="assignArea"></div>
            `;
            m.innerHTML = html;
        },

        renderAssignView: async (classId) => {
            if (!classId) {
                document.getElementById('assignArea').innerHTML = '';
                return;
            }
            classId = parseInt(classId);
            const allStudents = await DB.getAll('students');
            const assignments = await DB.getByIndex('assignments', 'classId', classId);
            const allAssigned = await DB.getAll('assignments');
            
            const assignedIds = assignments.map(a => a.studentId);
            const otherAssignedIds = allAssigned.filter(a => a.classId !== classId).map(a => a.studentId);
            
            const availableStudents = allStudents.filter(s => !assignedIds.includes(s.id));
            
            let html = `
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 fade-in duration-300">
                    <!-- Unassigned Students -->
                    <div class="glass-panel rounded-2xl border border-app-border overflow-hidden flex flex-col h-[500px]">
                        <div class="px-5 py-4 border-b border-app-border flex items-center justify-between shadow-md">
                            <h4 class="font-bold text-cyan-400"><i class="fas fa-users-slash mr-2"></i>Available Students</h4>
                            <span class="bg-cyan-500/10 border border-cyan-900/50 text-cyan-400 text-xs font-bold px-2 py-1 rounded">${availableStudents.length}</span>
                        </div>
                        <div class="p-4 flex-1 overflow-y-auto space-y-2 relative">
                            ${availableStudents.length === 0 ? '<div class="absolute inset-0 flex items-center justify-center text-gray-600 text-sm">No available students found.</div>' : ''}
                            <ul class="space-y-2">
                                ${availableStudents.map(s => {
                                    const isOtherAssigned = otherAssignedIds.includes(s.id);
                                    let badge = isOtherAssigned ? '<span class="text-[10px] bg-red-900/50 text-red-400 border border-red-800/50 px-1.5 py-0.5 rounded ml-2">Already in another class</span>' : '<span class="text-[10px] bg-green-900/50 text-green-400 border border-green-800/50 px-1.5 py-0.5 rounded ml-2">New</span>';
                                    return `
                                    <li class="flex items-center justify-between p-3 border border-app-border bg-app-bg/50 rounded-xl hover:border-cyan-500/50 transition cursor-default">
                                        <div>
                                            <p class="text-sm font-bold text-gray-200">${s.name} <span class="text-xs text-gray-500 font-mono ml-1">#${String(s.id).padStart(4, '0')}</span></p>
                                            <p class="text-xs text-gray-500 mt-0.5">Grade ${s.grade || '-'} ${badge}</p>
                                        </div>
                                        <button onclick="SMS.Actions.assignStudent(${classId}, ${s.id})" class="text-cyan-400 hover:bg-cyan-900/30 px-3 py-1.5 rounded-lg text-xs font-bold transition border border-cyan-900/50">Add <i class="fas fa-arrow-right ml-1"></i></button>
                                    </li>
                                `}).join('')}
                            </ul>
                        </div>
                    </div>

                    <!-- Assigned Students -->
                    <div class="glass-panel rounded-2xl border border-blue-500/30 overflow-hidden flex flex-col h-[500px] shadow-[0_0_20px_rgba(59,130,246,0.1)]">
                        <div class="px-5 py-4 border-b border-app-border flex items-center justify-between bg-blue-900/10 shadow-md">
                            <h4 class="font-bold text-blue-400"><i class="fas fa-users mr-2"></i>Assigned Students</h4>
                            <span class="bg-blue-500/20 border border-blue-500/50 text-blue-400 text-xs font-bold px-2 py-1 rounded">${assignments.length}</span>
                        </div>
                        <div class="p-4 flex-1 overflow-y-auto space-y-2 relative">
                            ${assignments.length === 0 ? '<div class="absolute inset-0 flex items-center justify-center text-gray-600 text-sm">No students assigned to this class yet.</div>' : ''}
                            <ul class="space-y-2">
                                ${assignments.map(a => {
                                    const s = allStudents.find(st => st.id === a.studentId);
                                    if(!s) return '';
                                    return `
                                    <li class="flex items-center justify-between p-3 bg-blue-900/10 border border-blue-900/50 rounded-xl hover:border-red-500/50 transition">
                                        <div>
                                            <p class="text-sm font-bold text-white">${s.name}</p>
                                            <p class="text-xs text-gray-500 mt-0.5 font-mono">ID: #${String(s.id).padStart(4, '0')}</p>
                                        </div>
                                        <button onclick="SMS.Actions.unassignStudent(${a.id}, ${classId})" class="text-gray-500 hover:text-red-400 hover:bg-red-900/30 px-2 py-1.5 rounded-lg text-xs transition border border-transparent hover:border-red-900/50 font-bold"><i class="fas fa-times mr-1"></i> Remove</button>
                                    </li>
                                `}).join('')}
                            </ul>
                        </div>
                    </div>
                </div>
            `;
            document.getElementById('assignArea').innerHTML = html;
        },

        attendance: async () => {
            const m = document.getElementById('mainContent');
            const classes = await DB.getAll('classes');
            
            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl p-6 mb-6">
                    <h3 class="text-lg font-bold text-white mb-4 flex items-center"><i class="fas fa-check-square text-emerald-500 mr-2"></i> Mark Attendance</h3>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl">
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Select a Class</label>
                            <select id="attClassSelect" onchange="SMS.Views.renderAttendanceView()" class="w-full px-4 py-3 bg-[rgba(15,23,42,0.6)] border border-app-border rounded-lg text-sm text-white focus:border-emerald-500 outline-none transition-colors">
                                <option value="">-- Choose Class --</option>
                                ${classes.map(c => `<option value="${c.id}">${c.name} (Grade ${c.grade})</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Date</label>
                            <input type="date" id="attDateSelect" onchange="SMS.Views.renderAttendanceView()" value="${new Date().toISOString().split('T')[0]}" class="w-full px-4 py-3 bg-[rgba(15,23,42,0.6)] border border-app-border rounded-lg text-sm text-white focus:border-emerald-500 outline-none" style="color-scheme: dark;">
                        </div>
                    </div>
                </div>
                <div id="attendanceArea"></div>
            `;
            m.innerHTML = html;
        },

        renderAttendanceView: async () => {
            const classIdStr = document.getElementById('attClassSelect').value;
            const dateStr = document.getElementById('attDateSelect').value;
            if(!classIdStr || !dateStr) {
                document.getElementById('attendanceArea').innerHTML = '';
                return;
            }
            
            const classId = parseInt(classIdStr);
            const assignments = await DB.getByIndex('assignments', 'classId', classId);
            const allStudents = await DB.getAll('students');
            
            const studentsInClass = assignments.map(a => allStudents.find(st => st.id === a.studentId)).filter(Boolean);
            
            // fetch existing attendance
            const allAtt = await DB.getAll('attendance');
            const todaysAtt = allAtt.filter(a => a.date === dateStr && a.classId === classId);
            
            let html = `
                <div class="glass-panel rounded-2xl border border-app-border overflow-hidden fade-in shadow-2xl relative min-h-[400px]">
                    <div class="p-5 border-b border-app-border flex items-center justify-between bg-emerald-900/10">
                        <h4 class="font-bold text-emerald-400">Student List</h4>
                        <span class="text-xs text-gray-400">${studentsInClass.length} students</span>
                    </div>
                    ${studentsInClass.length === 0 ? '<div class="absolute inset-0 flex items-center justify-center text-gray-600">No students found in this class.</div>' : ''}
                    <div class="overflow-x-auto p-0">
                        <table class="w-full text-left border-collapse whitespace-nowrap">
                            <tbody class="divide-y divide-app-border text-sm">
                                ${studentsInClass.map(s => {
                                    const rec = todaysAtt.find(att => att.studentId === s.id);
                                    const status = rec ? rec.status : ''; // Present, Absent or empty
                                    
                                    return `
                                    <tr class="hover:bg-white/5 transition border-app-border">
                                        <td class="px-6 py-4 font-bold text-white w-full max-w-sm">
                                            ${s.name} <span class="text-xs text-gray-500 font-mono ml-2">#${String(s.id).padStart(4, '0')}</span>
                                        </td>
                                        <td class="px-6 py-4 text-right">
                                            <div class="inline-flex rounded-lg border border-app-border overflow-hidden bg-[rgba(15,23,42,0.6)]">
                                                <button onclick="SMS.Actions.markAttendance(${classId}, '${dateStr}', ${s.id}, 'Present')" class="px-4 py-2 text-xs font-bold transition-colors ${status === 'Present' ? 'bg-emerald-600 text-white' : 'text-gray-400 hover:text-emerald-400'}"><i class="fas fa-check mr-1"></i> Present</button>
                                                <div class="w-px bg-app-border"></div>
                                                <button onclick="SMS.Actions.markAttendance(${classId}, '${dateStr}', ${s.id}, 'Absent')" class="px-4 py-2 text-xs font-bold transition-colors ${status === 'Absent' ? 'bg-red-600 text-white' : 'text-gray-400 hover:text-red-400'}"><i class="fas fa-times mr-1"></i> Absent</button>
                                            </div>
                                        </td>
                                    </tr>
                                    `
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
            document.getElementById('attendanceArea').innerHTML = html;
        },
        logs: async () => { 
            const m = document.getElementById('mainContent');
            const logs = await DB.getAll('activity_logs');
            logs.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
            m.innerHTML = `
                <div class="glass-panel rounded-2xl border border-app-border p-6 shadow-2xl fade-in max-w-4xl">
                    <h3 class="font-bold text-white mb-6"><i class="fas fa-list-alt text-gray-500 mr-2"></i> System Activity Logs</h3>
                    <div class="space-y-4">
                        ${logs.map(l => `
                            <div class="bg-app-bg border border-app-border rounded-lg p-4 flex justify-between items-center">
                                <div>
                                    <h4 class="text-sm font-bold text-gray-300">${l.action}</h4>
                                    <p class="text-xs text-gray-500 mt-1">${l.details}</p>
                                </div>
                                <div class="text-right">
                                    <p class="text-[10px] text-blue-500 font-mono tracking-wider">${Helpers.formatDate(l.timestamp)}</p>
                                    <p class="text-xs text-gray-400 mt-1 font-mono uppercase bg-white/5 px-2 py-0.5 rounded inline-block border border-white/5">@${l.user}</p>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
    };

    // --- Actions (CRUD Forms) ---
    const Actions = {
        addStudentModal: () => {
            const html = `
                <form id="modalForm" class="space-y-6">
                    <div class="grid grid-cols-2 gap-5">
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">First Name *</label>
                            <input type="text" id="stuFName" required class="w-full px-4 py-2 border border-blue-500/50 rounded-lg text-sm bg-blue-900/10 focus:ring-1 focus:ring-blue-500 outline-none text-white shadow-[0_0_10px_rgba(59,130,246,0.1)] transition-all" placeholder="e.g. Kamal">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Last Name *</label>
                            <input type="text" id="stuLName" required class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] focus:border-blue-500 outline-none text-white" placeholder="e.g. Perera">
                        </div>
                        
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Email</label>
                            <input type="email" id="stuEmail" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" placeholder="student@school.lk">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Phone</label>
                            <input type="text" id="stuPhone" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" placeholder="+94 77 123 4567">
                        </div>

                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Date of Birth</label>
                            <input type="date" id="stuDOB" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" style="color-scheme: dark;">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Gender</label>
                            <select id="stuGender" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white">
                                <option value="">Select</option>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                            </select>
                        </div>

                        <div class="col-span-2">
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Address</label>
                            <input type="text" id="stuAddress" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" placeholder="No. 123, Galle Rd, Colombo">
                        </div>

                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Guardian Name</label>
                            <input type="text" id="stuGuardName" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" placeholder="Parent/Guardian name">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Guardian Phone</label>
                            <input type="text" id="stuGuardPhone" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" placeholder="+94 77 123 4567">
                        </div>

                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Enrolled Date</label>
                            <input type="date" id="stuEnrollDate" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white" style="color-scheme: dark;">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Status</label>
                            <select id="stuStatus" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white">
                                <option value="Active">Active</option>
                                <option value="Inactive">Inactive</option>
                            </select>
                        </div>
                    </div>

                    <div class="mt-4 pt-6 border-t border-app-border">
                        <h4 class="text-[10px] font-bold text-orange-400 uppercase tracking-widest mb-4 flex items-center gap-2"><i class="fas fa-lock"></i> Account (Optional)</h4>
                        <div class="grid grid-cols-2 gap-5">
                            <div>
                                <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Username</label>
                                <input type="text" id="stuUsername" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg text-white" placeholder="student_xy">
                            </div>
                            <div>
                                <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Password</label>
                                <input type="password" id="stuPassword" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-app-bg text-white" placeholder="••••••">
                            </div>
                        </div>
                    </div>
                </form>
            `;
            UI.openModal('Add New Student', html, async () => {
                const usr = document.getElementById('stuUsername').value.trim();
                const pwd = document.getElementById('stuPassword').value;
                const fname = document.getElementById('stuFName').value;
                const lname = document.getElementById('stuLName').value;
                
                if (usr && pwd) {
                    const existing = await DB.get('users', usr);
                    if (existing) { UI.showToast('Username already exists!', 'error'); return; }
                    
                    await DB.add('users', {
                        username: usr,
                        password: pwd,
                        role: 'student',
                        name: `${fname} ${lname}`.trim(),
                        email: document.getElementById('stuEmail').value,
                        created: new Date().toISOString()
                    });
                }

                await DB.add('students', {
                    firstName: fname,
                    lastName: lname,
                    name: `${fname} ${lname}`.trim(),
                    email: document.getElementById('stuEmail').value,
                    phone: document.getElementById('stuPhone').value,
                    dob: document.getElementById('stuDOB').value,
                    gender: document.getElementById('stuGender').value,
                    address: document.getElementById('stuAddress').value,
                    guardianName: document.getElementById('stuGuardName').value,
                    guardianPhone: document.getElementById('stuGuardPhone').value,
                    enrollDate: document.getElementById('stuEnrollDate').value,
                    status: document.getElementById('stuStatus').value,
                    username: usr || null
                });
                
                await logActivity('Created Student', `Added new student: ${fname} ${lname}`);
                UI.closeModal();
                UI.showToast('Student profile has been saved successfully.', 'success', 'Student Added');
                Views.students();
            });
        },

        deleteStudent: async (id) => {
            if(confirm('Are you sure you want to delete this student?')) {
                // Get student to delete user
                const s = await DB.get('students', id);
                if(s && s.username) await DB.delete('users', s.username);
                
                await DB.delete('students', id);
                await logActivity('Deleted Student', `Removed student ID: ${id}`);
                UI.showToast('Student deleted from database.', 'success', 'Deleted');
                Views.students();
            }
        },

        addTeacherModal: () => {
            const html = `
                <form id="modalForm" class="space-y-6">
                    <div class="grid grid-cols-2 gap-5">
                        <div class="col-span-2">
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Full Name *</label>
                            <input type="text" id="tchName" required class="w-full px-4 py-2 border border-purple-500/50 rounded-lg text-sm bg-purple-900/10 focus:ring-1 focus:ring-purple-500 outline-none text-white transition-all">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Subject</label>
                            <input type="text" id="tchSubject" required class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] focus:border-purple-500 outline-none text-white">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Phone</label>
                            <input type="text" id="tchPhone" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white">
                        </div>
                    </div>
                </form>
            `;
            UI.openModal('Add New Teacher', html, async () => {
                const name = document.getElementById('tchName').value;
                const subject = document.getElementById('tchSubject').value;
                const phone = document.getElementById('tchPhone').value;
                
                await DB.add('teachers', { name, subject, phone });
                await logActivity('Added Teacher', `Registered teacher: ${name}`);
                UI.closeModal();
                UI.showToast('Teacher added successfully.', 'success', 'Teacher Saved');
                Views.teachers();
            }, 'Save Teacher', 'fas fa-chalkboard-teacher');
        },

        deleteTeacher: async (id) => {
            if(confirm('Delete this teacher record permanently?')) {
                await DB.delete('teachers', id);
                await logActivity('Deleted Teacher', `Removed teacher ID: ${id}`);
                UI.showToast('Teacher removed.', 'success');
                Views.teachers();
            }
        },

        addClassModal: async () => {
            const teachers = await DB.getAll('teachers');
            const html = `
                <form id="modalForm" class="space-y-6">
                    <div class="grid grid-cols-2 gap-5">
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Class Name *</label>
                            <input type="text" id="clsName" required class="w-full px-4 py-2 border border-emerald-500/50 rounded-lg text-sm bg-emerald-900/10 focus:ring-1 focus:ring-emerald-500 outline-none text-white transition-all" placeholder="e.g. 10-A">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Grade *</label>
                            <input type="number" id="clsGrade" required class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] focus:border-emerald-500 outline-none text-white" placeholder="1-13">
                        </div>
                        <div class="col-span-2">
                            <label class="block text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wider">Class Teacher</label>
                            <select id="clsTeacher" class="w-full px-4 py-2 border border-app-border rounded-lg text-sm bg-[rgba(15,23,42,0.6)] text-white">
                                <option value="">-- No Teacher Assigned --</option>
                                ${teachers.map(t => `<option value="${t.id}">${t.name} (${t.subject})</option>`).join('')}
                            </select>
                        </div>
                    </div>
                </form>
            `;
            UI.openModal('Create New Class', html, async () => {
                const name = document.getElementById('clsName').value;
                const grade = document.getElementById('clsGrade').value;
                const teacherId = document.getElementById('clsTeacher').value;
                
                await DB.add('classes', { name, grade, teacherId: teacherId ? parseInt(teacherId) : null });
                await logActivity('Created Class', `Class ${name} established for Grade ${grade}`);
                UI.closeModal();
                UI.showToast('Class created successfully.', 'success', 'Class Created');
                Views.classes();
            }, 'Create Class', 'fas fa-school');
        },

        deleteClass: async (id) => {
            if(confirm('Delete this class? Associated data might be affected.')) {
                await DB.delete('classes', id);
                await logActivity('Deleted Class', `Removed class ID: ${id}`);
                UI.showToast('Class removed.', 'success');
                Views.classes();
            }
        },

        assignStudent: async (classId, studentId) => {
            try {
                // Remove student from any other class first
                const existing = await DB.getByIndex('assignments', 'studentId', studentId);
                if(existing.length > 0) {
                    await DB.delete('assignments', existing[0].id);
                }
                
                await DB.add('assignments', { classId, studentId });
                UI.showToast('Student assigned to class.', 'success');
                Views.renderAssignView(classId);
            } catch(e) {
                console.error(e);
            }
        },

        unassignStudent: async (assignmentId, classId) => {
            await DB.delete('assignments', assignmentId);
            UI.showToast('Student removed from class.', 'success');
            Views.renderAssignView(classId);
        },

        markAttendance: async (classId, date, studentId, status) => {
            try {
                const allAtt = await DB.getAll('attendance');
                const existing = allAtt.find(a => a.date === date && a.classId === classId && a.studentId === studentId);
                
                if (existing) {
                    existing.status = status;
                    await DB.put('attendance', existing);
                } else {
                    await DB.add('attendance', { classId, date, studentId, status });
                }
                
                // Re-render specifically without toast to make marking fast
                Views.renderAttendanceView();
            } catch(e) {
                console.error(e);
            }
        }
    };

    Object.assign(Helpers, {
        filterTable: (input, tableId) => {
            const filter = input.value.toLowerCase();
            const table = document.getElementById(tableId);
            const tr = table.getElementsByTagName("tr");
            for (let i = 1; i < tr.length; i++) {
                let match = false;
                const tds = tr[i].getElementsByTagName("td");
                for(let j = 0; j < tds.length - 1; j++) {
                    if (tds[j]) {
                        if (tds[j].textContent.toLowerCase().indexOf(filter) > -1) {
                            match = true;
                            break;
                        }
                    }
                }
                tr[i].style.display = match ? "" : "none";
            }
        },
        updateClock: () => {
            const clock = document.getElementById('headerClock');
            if(clock) {
                const now = new Date();
                const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute:'2-digit' };
                clock.textContent = now.toLocaleDateString('en-US', options);
            }
        }
    });

    // --- Bootstrapper ---
    return {
        init: async () => {
            try {
                await initDB();
                
                setInterval(Helpers.updateClock, 1000);
                Helpers.updateClock();

                const loggedIn = checkSession();
                const initOverlay = document.getElementById('initOverlay');
                const loginView = document.getElementById('loginView');
                const dashboardView = document.getElementById('dashboardView');

                initOverlay.style.opacity = '0';
                setTimeout(() => {
                    initOverlay.style.display = 'none';
                    if (loggedIn) {
                        SMS.setupDashboard();
                        dashboardView.classList.remove('hidden');
                        setTimeout(() => { dashboardView.classList.remove('opacity-0'); }, 10);
                    } else {
                        loginView.classList.remove('hidden');
                        setTimeout(() => { loginView.classList.remove('opacity-0'); }, 10);
                    }
                }, 500);

                document.getElementById('loginForm').onsubmit = async (e) => {
                    e.preventDefault();
                    const u = document.getElementById('username').value;
                    const p = document.getElementById('password').value;
                    
                    const success = await login(u, p);
                    if (success) {
                        loginView.classList.add('opacity-0');
                        setTimeout(() => {
                            loginView.classList.add('hidden');
                            SMS.setupDashboard();
                            dashboardView.classList.remove('hidden');
                            setTimeout(() => { dashboardView.classList.remove('opacity-0'); }, 10);
                        }, 500);
                    } else {
                        const err = document.getElementById('loginError');
                        err.classList.remove('hidden');
                        err.classList.add('animate-pulse');
                        setTimeout(()=> err.classList.remove('animate-pulse'), 1000);
                    }
                };

            } catch (err) {
                console.error("Initialization Failed:", err);
                document.getElementById('initOverlay').innerHTML = `<h2 class="text-red-500 text-xl font-bold"><i class="fas fa-exclamation-triangle"></i> System Failure</h2><p class="mt-2 text-gray-500">${err.message}</p>`;
            }
        },

        setupDashboard: () => {
            document.getElementById('userNameDisplay').textContent = currentUser.name;
            document.getElementById('userRoleDisplay').textContent = currentUser.role === 'admin' ? 'System Administrator' : currentUser.role;
            
            // Generate avatar based on username using ui-avatars
            const avatarColor = currentUser.role === 'admin' ? 'ef4444' : '3b82f6';
            document.getElementById('userAvatar').src = `https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser.name)}&background=${avatarColor}&color=fff&rounded=true&bold=true`;
            
            UI.buildSidebar();
            Views.dashboard(); // load default view
        },

        logout,
        Views,
        Actions,
        UI,
        Helpers
    };

})();

document.addEventListener('DOMContentLoaded', () => {
    SMS.init();
});
