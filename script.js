const TEACHER_PIN = "1234";
const FIREBASE_PROJECT_ID = "imc-prayer-tracker";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

const PRAYER_LIST = [
    { key: "Subh", label: "Subh", icon: "⛅" },
    { key: "Zuhur", label: "Zuhur", icon: "☀️" },
    { key: "Asr", label: "Asr", icon: "🌤️" },
    { key: "Maghrib", label: "Maghrib", icon: "🌅" },
    { key: "Isha", label: "Isha", icon: "🌙" }
];

const PRAYER_OPTIONS = [
    { label: "ജമാഅത്ത്", pt: 5, cls: "selected-jamaah" },
    { label: "അദാഅ്", pt: 3, cls: "selected-adaa" },
    { label: "ഖളാഅ്", pt: 1, cls: "selected-qada" },
    { label: "ചെയ്തില്ല", pt: 0, cls: "selected-none" }
];

let classesList = JSON.parse(localStorage.getItem('imcClasses')) || ["Class 3", "Class 5"];
let studentsData = JSON.parse(localStorage.getItem('imcStudents')) || [
    { name: "അഹമ്മദ്", class: "Class 3", parent: "റഷീദ്" },
    { name: "ഫാത്തിമ", class: "Class 3", parent: "സലീം" },
    { name: "ആയിഷ", class: "Class 3", parent: "നാസർ" },
    { name: "അർജുൻ", class: "Class 5", parent: "രാജേഷ്" }
];

let assignedTasks = JSON.parse(localStorage.getItem('imcAssignedTasks')) || [
    {
        id: "101",
        class: "Class 3",
        title: "നോട്ട് ഫുൾ ആക്കുക",
        frequency: "One-time",
        subtask: "ഫിഖ്ഹ് - 13 പാഠം",
        points: 13
    }
];

let taskSubmissions = JSON.parse(localStorage.getItem('imcTaskSubmissions')) || [];
let prayerSubmissions = JSON.parse(localStorage.getItem('imcPrayerSubmissions')) || [];

let draftPrayers = {
    Subh: null,
    Zuhur: null,
    Asr: null,
    Maghrib: null,
    Isha: null
};

let selectedSubmitClass = classesList[0] || "Class 3";
let selectedTaskClass = classesList[0] || "Class 3";
let selectedManageClass = classesList[0] || "Class 3";
let selectedTeacherTaskClass = classesList[0] || "Class 3";
let isTeacherUnlocked = false;

window.onload = function() {
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('entry-date').value = today;
    renderAll();
    syncFromCloud();
    setInterval(syncFromCloud, 8000); // ഓരോ 8 സെക്കൻഡിലും ക്ലൗഡിലെ പുതിയ അപ്‌ഡേറ്റുകൾ പരിശോധിക്കും
};

function saveLocalCache() {
    localStorage.setItem('imcClasses', JSON.stringify(classesList));
    localStorage.setItem('imcStudents', JSON.stringify(studentsData));
    localStorage.setItem('imcAssignedTasks', JSON.stringify(assignedTasks));
    localStorage.setItem('imcTaskSubmissions', JSON.stringify(taskSubmissions));
    localStorage.setItem('imcPrayerSubmissions', JSON.stringify(prayerSubmissions));
}

// --- FIRESTORE CLOUD SYNC FUNCTIONS ---
function toFirestoreFields(obj) {
    const fields = {};
    for (const [key, val] of Object.entries(obj)) {
        fields[key] = { stringValue: JSON.stringify(val) };
    }
    return { fields };
}

function fromFirestoreDoc(doc) {
    const out = { _docName: doc.name };
    const fields = doc.fields || {};
    for (const [key, fieldObj] of Object.entries(fields)) {
        if (fieldObj.stringValue !== undefined) {
            try {
                out[key] = JSON.parse(fieldObj.stringValue);
            } catch {
                out[key] = fieldObj.stringValue;
            }
        }
    }
    return out;
}

async function upsertCloudDoc(collectionName, docId, dataObj) {
    const url = `${FIRESTORE_BASE}/${collectionName}/${encodeURIComponent(String(docId))}`;
    try {
        await fetch(url, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(toFirestoreFields(dataObj))
        });
    } catch (err) {
        console.warn("Cloud write error:", err);
    }
}

async function deleteCloudDoc(collectionName, docId) {
    const url = `${FIRESTORE_BASE}/${collectionName}/${encodeURIComponent(String(docId))}`;
    try {
        await fetch(url, { method: "DELETE" });
    } catch (err) {
        console.warn("Cloud delete error:", err);
    }
}

async function fetchCloudCollection(collectionName) {
    const url = `${FIRESTORE_BASE}/${collectionName}?pageSize=200`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Firestore fetch failed");
    const json = await res.json();
    if (!json.documents) return [];
    return json.documents.map(fromFirestoreDoc);
}

async function syncFromCloud() {
    try {
        const [cloudClasses, cloudStudents, cloudTasks, cloudTaskSubs, cloudPrayers] = await Promise.all([
            fetchCloudCollection("imc_classes"),
            fetchCloudCollection("imc_students"),
            fetchCloudCollection("imc_tasks"),
            fetchCloudCollection("imc_task_submissions"),
            fetchCloudCollection("imc_prayer_submissions")
        ]);

        if (cloudClasses.length > 0) {
            classesList = cloudClasses.map(c => c.name).filter(Boolean);
            if (!classesList.includes(selectedSubmitClass)) selectedSubmitClass = classesList[0];
            if (!classesList.includes(selectedTaskClass)) selectedTaskClass = classesList[0];
            if (!classesList.includes(selectedManageClass)) selectedManageClass = classesList[0];
            if (!classesList.includes(selectedTeacherTaskClass)) selectedTeacherTaskClass = classesList[0];
        }

        if (cloudStudents.length > 0) {
            studentsData = cloudStudents;
        }

        if (cloudTasks.length > 0) {
            assignedTasks = cloudTasks;
        }

        taskSubmissions = cloudTaskSubs;
        prayerSubmissions = cloudPrayers;

        saveLocalCache();
        renderAll();
    } catch (err) {
        // ഓഫ്‌ലൈൻ അല്ലെങ്കിൽ ആദ്യ തവണ ഡാറ്റ ശൂന്യമാകുമ്പോൾ ലോക്കൽ ഡാറ്റ നിലനിർത്തും
    }
}

function getInitials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
}

function formatReadableDate(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr + "T00:00:00");
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function getStudentConfirmedPoints(studentName) {
    let pts = 0;
    prayerSubmissions.forEach(pr => {
        if (pr.student === studentName && pr.status === 'confirmed') pts += pr.points;
    });
    taskSubmissions.forEach(sub => {
        if (sub.student === studentName && sub.status === 'confirmed') pts += sub.points;
    });
    return pts;
}

function switchView(viewName, btn) {
    document.querySelectorAll('.page-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.pill-btn, .lock-btn').forEach(b => b.classList.remove('active'));

    document.getElementById(viewName + '-view').classList.add('active');
    if (btn) btn.classList.add('active');
    renderAll();
    syncFromCloud();
}

function openTeacherLock() {
    document.querySelectorAll('.page-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.pill-btn, .lock-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('.lock-btn').classList.add('active');

    if (isTeacherUnlocked) {
        document.getElementById('teacher-view').classList.add('active');
    } else {
        document.getElementById('teacher-pin-input').value = "";
        document.getElementById('teacher-lock-view').classList.add('active');
    }
    renderAll();
    syncFromCloud();
}

function verifyTeacherPin() {
    const entered = document.getElementById('teacher-pin-input').value.trim();
    if (entered === TEACHER_PIN) {
        isTeacherUnlocked = true;
        document.getElementById('teacher-lock-view').classList.remove('active');
        document.getElementById('teacher-view').classList.add('active');
        renderAll();
        syncFromCloud();
    } else {
        alert("തെറ്റായ PIN! ശരിയായ PIN നൽകുക (Default: 1234).");
    }
}

function lockTeacherPortal() {
    isTeacherUnlocked = false;
    openTeacherLock();
}

function switchTeacherSubtab(subtab, btn) {
    document.querySelectorAll('.teacher-subview').forEach(s => s.classList.add('hidden'));
    document.querySelectorAll('.subtab-btn').forEach(b => b.classList.remove('active'));

    document.getElementById('t-subtab-' + subtab).classList.remove('hidden');
    if (btn) btn.classList.add('active');
    renderAll();
    syncFromCloud();
}

function toggleNewTaskForm() {
    document.getElementById('teacher-task-form').classList.toggle('hidden');
}

async function addNewClass() {
    const input = document.getElementById('new-class-input');
    const clsName = input.value.trim();
    if (!clsName) return alert("ക്ലാസിന്റെ പേര് നൽകുക!");
    if (classesList.includes(clsName)) return alert("ഈ ക്ലാസ് ഇതിനകം നിലവിലുണ്ട്!");

    classesList.push(clsName);
    selectedManageClass = clsName;
    selectedTeacherTaskClass = clsName;
    input.value = "";
    saveLocalCache();
    renderAll();
    await upsertCloudDoc("imc_classes", clsName, { name: clsName });
}

async function addNewStudent() {
    const nameInput = document.getElementById('new-student-input');
    const parentInput = document.getElementById('new-parent-input');

    const stName = nameInput.value.trim();
    const pName = parentInput ? parentInput.value.trim() : "";

    if (!stName) return alert("കുട്ടിയുടെ പേര് നൽകുക!");

    const docId = `${selectedManageClass}_${stName}`.replace(/\s+/g, "_");
    const studentObj = {
        id: docId,
        name: stName,
        class: selectedManageClass,
        parent: pName || (stName + "-ന്റെ രക്ഷിതാവ്")
    };

    studentsData.push(studentObj);
    nameInput.value = "";
    if (parentInput) parentInput.value = "";

    saveLocalCache();
    renderAll();
    await upsertCloudDoc("imc_students", docId, studentObj);
}

async function editStudentParent(studentName) {
    const target = studentsData.find(s => s.name === studentName && s.class === selectedManageClass)
                || studentsData.find(s => s.name === studentName);
    if (!target) return;

    const currentParent = target.parent || "";
    const updatedParent = prompt(`${target.name} എന്ന കുട്ടിയുടെ രക്ഷിതാവിന്റെ പേര് നൽകുക:`, currentParent);

    if (updatedParent === null) return;

    const cleanParent = updatedParent.trim();
    if (!cleanParent) {
        return alert("രക്ഷിതാവിന്റെ പേര് ശൂന്യമായിരിക്കരുത്!");
    }

    target.parent = cleanParent;
    if (!target.id) {
        target.id = `${target.class}_${target.name}`.replace(/\s+/g, "_");
    }

    saveLocalCache();
    renderAll();
    await upsertCloudDoc("imc_students", target.id, target);
    alert("രക്ഷിതാവിന്റെ പേര് അപ്‌ഡേറ്റ് ചെയ്തു!");
}
}

async function deleteStudent(studentName) {
    if (!confirm(studentName + " എന്ന കുട്ടിയെ ലിസ്റ്റിൽ നിന്ന് നീക്കണോ?")) return;
    const target = studentsData.find(s => s.name === studentName);
    studentsData = studentsData.filter(s => s.name !== studentName);
    saveLocalCache();
    renderAll();
    if (target && target.id) {
        await deleteCloudDoc("imc_students", target.id);
    }
}

async function deleteAssignedTask(taskId) {
    if (!confirm("ഈ ടാസ്ക് ഡിലീറ്റ് ചെയ്യണോ?")) return;
    const relatedSubs = taskSubmissions.filter(sub => String(sub.taskId) === String(taskId));
    assignedTasks = assignedTasks.filter(t => String(t.id) !== String(taskId));
    taskSubmissions = taskSubmissions.filter(sub => String(sub.taskId) !== String(taskId));
    saveLocalCache();
    renderAll();

    await deleteCloudDoc("imc_tasks", String(taskId));
    for (const sub of relatedSubs) {
        await deleteCloudDoc("imc_task_submissions", String(sub.id));
    }
}

function selectSubmitClass(cls) {
    selectedSubmitClass = cls;
    resetSelection();
    renderAll();
}

function selectTaskClass(cls) {
    selectedTaskClass = cls;
    renderAll();
}

function selectManageClass(cls) {
    selectedManageClass = cls;
    renderAll();
}

function selectTeacherTaskClass(cls) {
    selectedTeacherTaskClass = cls;
    renderAll();
}

function resetDraftPrayers() {
    draftPrayers = { Subh: null, Zuhur: null, Asr: null, Maghrib: null, Isha: null };
}

function loadStudentPrayerForm() {
    const student = document.getElementById('parent-student-select').value;
    const area = document.getElementById('prayer-submit-area');

    if (!student) {
        area.classList.add('hidden');
        return;
    }

    resetDraftPrayers();
    area.classList.remove('hidden');
    document.getElementById('selected-child-avatar').textContent = getInitials(student);
    document.getElementById('selected-child-name').textContent = student;
    document.getElementById('selected-child-confirmed-pts').textContent = getStudentConfirmedPoints(student);
    renderPrayerCards();
}

function resetSelection() {
    document.getElementById('parent-student-select').value = "";
    document.getElementById('prayer-submit-area').classList.add('hidden');
    resetDraftPrayers();
}

function choosePrayerOption(prayerKey, pt) {
    draftPrayers[prayerKey] = pt;
    renderPrayerCards();
}

function renderPrayerCards() {
    const container = document.getElementById('prayer-cards-container');
    container.innerHTML = PRAYER_LIST.map(p => {
        const chosenPt = draftPrayers[p.key];
        const btnsHtml = PRAYER_OPTIONS.map(opt => {
            const isSelected = chosenPt === opt.pt;
            const activeClass = isSelected ? opt.cls : "";
            return `
                <button type="button" class="prayer-opt-btn ${activeClass}" onclick="choosePrayerOption('${p.key}', ${opt.pt})">
                    <span class="opt-label">${opt.label}</span>
                    <span class="opt-pt">${opt.pt} pt</span>
                </button>
            `;
        }).join('');

        return `
            <div class="single-prayer-card">
                <div class="prayer-card-title">
                    <span>${p.icon}</span>
                    <span>${p.label}</span>
                </div>
                <div class="prayer-options-grid">${btnsHtml}</div>
            </div>
        `;
    }).join('');

    let selectedCount = 0;
    let totalPts = 0;

    PRAYER_LIST.forEach(p => {
        const val = draftPrayers[p.key];
        if (val !== null) {
            selectedCount += 1;
            totalPts += val;
        }
    });

    document.getElementById('prayer-selected-count').textContent = `${selectedCount} prayers selected`;
    document.getElementById('prayer-total-points').textContent = `${totalPts} points total`;

    const submitBtn = document.getElementById('btn-submit-confirmation');
    submitBtn.classList.toggle('ready', selectedCount > 0);
}

function getPrayerLabel(pts) {
    if (pts === 5) return { text: "ജമാഅത്ത് +5", cls: "chip-jamaah" };
    if (pts === 3) return { text: "അദാഅ് +3", cls: "chip-adaa" };
    if (pts === 1) return { text: "ഖളാഅ് +1", cls: "chip-qada" };
    return { text: "ചെയ്തില്ല 0", cls: "chip-none" };
}

async function submitPrayerEntry() {
    const studentName = document.getElementById('parent-student-select').value;
    const date = document.getElementById('entry-date').value;
    if (!studentName) return alert("ദയവായി കുട്ടിയെ തിരഞ്ഞെടുക്കുക!");

    const anyChosen = Object.values(draftPrayers).some(v => v !== null);
    if (!anyChosen) return alert("കുറഞ്ഞത് ഒരു നിസ്കാരമെങ്കിലും തിരഞ്ഞെടുക്കുക!");

    const cleanPrayers = {
        Subh: draftPrayers.Subh ?? 0,
        Zuhur: draftPrayers.Zuhur ?? 0,
        Asr: draftPrayers.Asr ?? 0,
        Maghrib: draftPrayers.Maghrib ?? 0,
        Isha: draftPrayers.Isha ?? 0
    };

    const totalPts = cleanPrayers.Subh + cleanPrayers.Zuhur + cleanPrayers.Asr + cleanPrayers.Maghrib + cleanPrayers.Isha;
    const stObj = studentsData.find(s => s.name === studentName);
    const entryId = String(Date.now());

    const entryObj = {
        id: entryId,
        student: studentName,
        class: stObj ? stObj.class : selectedSubmitClass,
        parent: stObj ? stObj.parent : "രക്ഷിതാവ്",
        date: date,
        prayers: cleanPrayers,
        points: totalPts,
        status: 'pending_approval'
    };

    prayerSubmissions.push(entryObj);
    saveLocalCache();
    alert(`${studentName}-ന്റെ നിസ്കാര വിവരങ്ങൾ (${totalPts} pts) അധ്യാപകന്റെ സ്ഥിരീകരണത്തിനായി അയച്ചു!`);
    resetSelection();
    renderAll();
    await upsertCloudDoc("imc_prayer_submissions", entryId, entryObj);
}

document.getElementById('teacher-task-form').addEventListener('submit', async function(e) {
    e.preventDefault();
    const targetStudent = document.getElementById('t-student').value;
    const title = document.getElementById('t-title').value.trim();
    const subtask = document.getElementById('t-subtask').value.trim();
    const frequency = document.getElementById('t-frequency').value;
    const points = parseInt(document.getElementById('t-points').value);

    const taskId = String(Date.now());
    const taskObj = {
        id: taskId,
        class: selectedTeacherTaskClass,
        title: title,
        frequency: frequency,
        subtask: subtask,
        points: points
    };

    assignedTasks.push(taskObj);
    await upsertCloudDoc("imc_tasks", taskId, taskObj);

    const targetStudents = targetStudent === "__ALL_CLASS__"
        ? studentsData.filter(s => s.class === selectedTeacherTaskClass)
        : studentsData.filter(s => s.name === targetStudent);

    for (const st of targetStudents) {
        const subId = `${taskId}_${st.name}`.replace(/\s+/g, "_");
        const subObj = {
            id: subId,
            taskId: taskId,
            student: st.name,
            class: st.class,
            parent: st.parent,
            title: title,
            subtask: subtask,
            date: new Date().toISOString().split('T')[0],
            points: points,
            status: 'assigned'
        };
        taskSubmissions.push(subObj);
        await upsertCloudDoc("imc_task_submissions", subId, subObj);
    }

    saveLocalCache();
    this.reset();
    document.getElementById('teacher-task-form').classList.add('hidden');
    alert("പുതിയ ടാസ്ക് ചേർത്തു!");
    renderAll();
});

async function parentMarkTaskDone(subId) {
    const sub = taskSubmissions.find(x => String(x.id) === String(subId));
    if (sub) {
        sub.status = 'review_pending';
        sub.date = new Date().toISOString().split('T')[0];
        saveLocalCache();
        alert("ടാസ്ക് പൂർത്തിയാക്കിയതായി അധ്യാപകന്റെ റിവ്യൂവിനായി അയച്ചു!");
        renderAll();
        await upsertCloudDoc("imc_task_submissions", sub.id, sub);
    }
}

async function confirmTaskReview(subId) {
    const sub = taskSubmissions.find(x => String(x.id) === String(subId));
    if (sub) {
        sub.status = 'confirmed';
        saveLocalCache();
        renderAll();
        await upsertCloudDoc("imc_task_submissions", sub.id, sub);
    }
}

async function sendBackTaskReview(subId) {
    const sub = taskSubmissions.find(x => String(x.id) === String(subId));
    if (sub) {
        sub.status = 'assigned';
        saveLocalCache();
        renderAll();
        await upsertCloudDoc("imc_task_submissions", sub.id, sub);
    }
}

async function approvePrayer(prayerId) {
    const pr = prayerSubmissions.find(x => String(x.id) === String(prayerId));
    if (pr) {
        pr.status = 'confirmed';
        saveLocalCache();
        renderAll();
        await upsertCloudDoc("imc_prayer_submissions", pr.id, pr);
    }
}

async function rejectPrayer(prayerId) {
    const pr = prayerSubmissions.find(x => String(x.id) === String(prayerId));
    if (pr) {
        pr.status = 'rejected';
        saveLocalCache();
        renderAll();
        await upsertCloudDoc("imc_prayer_submissions", pr.id, pr);
    }
}

function renderSelectedChildTasks() {
    const childName = document.getElementById('task-student-select').value;
    const box = document.getElementById('tasks-display-box');

    if (!childName) {
        box.className = "form-card tasks-empty-card";
        box.innerHTML = `
            <div class="empty-clipboard">📋</div>
            <p class="empty-task-text">Select your child to see their assigned tasks.</p>
        `;
        return;
    }

    const childSubs = taskSubmissions.filter(x => x.student === childName);
    box.className = "form-card";

    if (childSubs.length === 0) {
        box.innerHTML = `<p style="text-align:center; color:#6b7280; margin:16px 0;">${childName} എന്ന കുട്ടിക്ക് നിലവിൽ ടാസ്ക്കുകൾ ഒന്നുമില്ല.</p>`;
    } else {
        box.innerHTML = `<h3>${childName}-ന്റെ ടാസ്ക്കുകൾ</h3>` + childSubs.map(x => {
            let statusBadge = "";
            let actionBtn = "";
            if (x.status === 'assigned') {
                statusBadge = `<span class="tag-pill-gray">Pending</span>`;
                actionBtn = `<button class="btn-small-action" onclick="parentMarkTaskDone('${x.id}')">✅ പൂർത്തിയാക്കി</button>`;
            } else if (x.status === 'review_pending') {
                statusBadge = `<span class="review-chip">In Review</span>`;
            } else {
                statusBadge = `<span class="tag-pill-mint">Confirmed (+${x.points}pt)</span>`;
            }

            return `
                <div class="item-row">
                    <div>
                        <strong>${x.title}</strong> ${statusBadge}<br>
                        <small>${x.subtask || ""} • ${x.points}pt</small>
                    </div>
                    ${actionBtn}
                </div>
            `;
        }).join('');
    }
}

function renderAll() {
    const reviewPendingList = taskSubmissions.filter(x => x.status === 'review_pending');
    const approvalPendingList = prayerSubmissions.filter(x => x.status === 'pending_approval');

    document.getElementById('badge-task-reviews').textContent = reviewPendingList.length;
    document.getElementById('badge-approvals').textContent = approvalPendingList.length;

    document.getElementById('submit-class-pills').innerHTML = classesList.map(cls => `
        <button type="button" class="class-btn ${cls === selectedSubmitClass ? 'active' : ''}" onclick="selectSubmitClass('${cls}')">${cls}</button>
    `).join('');

    const prevSubmitChild = document.getElementById('parent-student-select').value;
    const submitChildren = studentsData.filter(s => s.class === selectedSubmitClass);
    document.getElementById('parent-student-select').innerHTML =
        `<option value="">— Select your child —</option>` +
        submitChildren.map(s => `<option value="${s.name}">${s.name}</option>`).join('');

    if (submitChildren.some(s => s.name === prevSubmitChild)) {
        document.getElementById('parent-student-select').value = prevSubmitChild;
        document.getElementById('selected-child-confirmed-pts').textContent = getStudentConfirmedPoints(prevSubmitChild);
        renderPrayerCards();
    }

    document.getElementById('task-class-pills').innerHTML = classesList.map(cls => `
        <button type="button" class="class-btn ${cls === selectedTaskClass ? 'active' : ''}" onclick="selectTaskClass('${cls}')">${cls}</button>
    `).join('');

    const prevTaskChild = document.getElementById('task-student-select').value;
    const taskChildren = studentsData.filter(s => s.class === selectedTaskClass);
    document.getElementById('task-student-select').innerHTML =
        `<option value="">— Select your child —</option>` +
        taskChildren.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
    if (taskChildren.some(s => s.name === prevTaskChild)) {
        document.getElementById('task-student-select').value = prevTaskChild;
    }
    renderSelectedChildTasks();

    document.getElementById('manage-class-pills').innerHTML = classesList.map(cls => {
        const count = studentsData.filter(s => s.class === cls).length;
        return `
            <button type="button" class="class-btn ${cls === selectedManageClass ? 'active' : ''}" onclick="selectManageClass('${cls}')">
                ${cls} <span class="count-pill">${count}</span>
            </button>
        `;
    }).join('');

    const manageStudents = studentsData.filter(s => s.class === selectedManageClass);
            document.getElementById('manage-student-list').innerHTML = manageStudents.length === 0
                ? `<p style="color:#6b7280; font-size:0.9rem;">ഈ ക്ലാസ്സിൽ കുട്ടികളെ ചേർത്തിട്ടില്ല.</p>`
                : manageStudents.map(st => `
                    <div class="manage-student-row">
                        <div class="rank-left">
                            <div class="small-avatar">${getInitials(st.name)}</div>
                            <div>
                                <strong>${st.name}</strong><br>
                                <small style="color:#6b7280;">രക്ഷിതാവ്: ${st.parent || (st.name + "-ന്റെ രക്ഷിതാവ്")}</small>
                            </div>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <button type="button" class="btn-secondary-outline" onclick="editStudentParent('${st.name.replace(/'/g, "\\'")}')" title="രക്ഷിതാവിന്റെ പേര് മാറ്റുക">✏️ എഡിറ്റ്</button>
                            <button type="button" class="btn-delete-icon" onclick="deleteStudent('${st.name.replace(/'/g, "\\'")}')" title="Delete">🗑</button>
                        </div>
                    </div>
                `).join('');

    document.getElementById('teacher-task-class-pills').innerHTML = classesList.map(cls => `
        <button type="button" class="class-btn ${cls === selectedTeacherTaskClass ? 'active' : ''}" onclick="selectTeacherTaskClass('${cls}')">${cls}</button>
    `).join('');

    const classStudents = studentsData.filter(s => s.class === selectedTeacherTaskClass);
    document.getElementById('t-student').innerHTML =
        `<option value="__ALL_CLASS__">ക്ലാസ്സിലെ എല്ലാ കുട്ടികൾക്കും (${selectedTeacherTaskClass})</option>` +
        classStudents.map(s => `<option value="${s.name}">${s.name}</option>`).join('');

    const filteredTasks = assignedTasks.filter(t => t.class === selectedTeacherTaskClass);
    document.getElementById('teacher-tasks-cards-list').innerHTML = filteredTasks.length === 0
        ? `<div class="form-card"><p style="color:#6b7280; margin:0;">${selectedTeacherTaskClass}-ൽ ടാസ്ക്കുകൾ ഒന്നും നൽകിയിട്ടില്ല.</p></div>`
        : filteredTasks.map(task => {
            const studentRowsHtml = classStudents.map(st => {
                const sub = taskSubmissions.find(x => String(x.taskId) === String(task.id) && x.student === st.name);
                const isConfirmed = sub && sub.status === 'confirmed';
                const isReview = sub && sub.status === 'review_pending';
                const confirmedCount = isConfirmed ? 1 : 0;
                const percent = isConfirmed ? 100 : (isReview ? 50 : 0);

                return `
                    <div class="student-progress-row">
                        <div class="student-progress-top">
                            <div class="student-progress-left">
                                <div class="small-avatar">${getInitials(st.name)}</div>
                                <strong>${st.name}</strong>
                            </div>
                            <div class="student-progress-right">
                                ${isReview ? `<span class="review-chip">1 to review</span>` : ""}
                                <span>${confirmedCount}/1 confirmed</span>
                            </div>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill" style="width: ${percent}%;"></div>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div class="teacher-task-card">
                    <div class="task-card-header">
                        <h4 class="task-card-title">${task.title}</h4>
                        <button type="button" class="btn-delete-icon" onclick="deleteAssignedTask('${task.id}')" title="Delete Task">🗑</button>
                    </div>
                    <div class="task-tags">
                        <span class="tag-pill-gray">↻ ${task.frequency}</span>
                        <span class="tag-pill-mint">${task.subtask || "Task"} • ${task.points}pt</span>
                    </div>
                    <div class="task-meta-sub">1 sub-tasks • ${task.points} pts available</div>
                    ${studentRowsHtml}
                </div>
            `;
        }).join('');

    document.getElementById('task-reviews-list').innerHTML = reviewPendingList.length === 0
        ? `<p style="color:#6b7280;">റിവ്യൂ ചെയ്യാൻ പെൻഡിങ് ടാസ്ക്കുകൾ ഒന്നുമില്ല.</p>`
        : reviewPendingList.map(item => `
            <div class="review-item-card">
                <div class="review-top">
                    <div class="rank-left">
                        <div class="small-avatar">${getInitials(item.student)}</div>
                        <div>
                            <strong>${item.student}</strong><br>
                            <small>${item.title} • ${item.class} • ${formatReadableDate(item.date)}</small>
                        </div>
                    </div>
                    <span class="pts-green-text">+${item.points} pts</span>
                </div>
                ${item.subtask ? `<span class="subtask-pill-badge">⊙ ${item.subtask}</span>` : ""}
                <div class="action-btn-row">
                    <button type="button" class="btn-confirm-solid" onclick="confirmTaskReview('${item.id}')">✓ Confirm</button>
                    <button type="button" class="btn-secondary-outline" onclick="sendBackTaskReview('${item.id}')">↩ Send back</button>
                </div>
            </div>
        `).join('');

    document.getElementById('pending-approvals-list').innerHTML = approvalPendingList.length === 0
        ? `<p style="color:#6b7280;">അപ്രൂവ് ചെയ്യാൻ നിസ്കാര വിവരങ്ങൾ ഒന്നുമില്ല.</p>`
        : approvalPendingList.map(pr => {
            const chips = Object.entries(pr.prayers || {}).map(([name, pts]) => {
                const info = getPrayerLabel(pts);
                return `<span class="prayer-chip ${info.cls}">${name} • ${info.text}</span>`;
            }).join('');

            return `
                <div class="review-item-card">
                    <div class="review-top">
                        <div class="rank-left">
                            <div class="small-avatar">${getInitials(pr.student)}</div>
                            <div>
                                <strong>${pr.student}</strong><br>
                                <small>${pr.class} • ${formatReadableDate(pr.date)}</small>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span class="pts-green-text">${pr.points} pts</span>
                            <span class="pending-amber-badge">🕒 Pending</span>
                        </div>
                    </div>
                    <div class="prayer-chips-grid">${chips}</div>
                    <div class="action-btn-row">
                        <button type="button" class="btn-confirm-solid" onclick="approvePrayer('${pr.id}')">✓ Confirm</button>
                        <button type="button" class="btn-secondary-outline" onclick="rejectPrayer('${pr.id}')">⊗ Reject</button>
                    </div>
                </div>
            `;
        }).join('');

    const confirmedPrayers = prayerSubmissions.filter(x => x.status === 'confirmed');
    document.getElementById('mark-prayers-list').innerHTML = confirmedPrayers.length === 0
        ? `<p style="color:#6b7280;">കൺഫോം ചെയ്ത നിസ്കാര രേഖകൾ ഇതുവരെ ഇല്ല.</p>`
        : confirmedPrayers.map(pr => `
            <div class="item-row">
                <div>
                    <strong>${pr.student}</strong> (${pr.class})<br>
                    <small>${formatReadableDate(pr.date)} • ${pr.points} pts confirmed</small>
                </div>
                <span class="tag-pill-mint">Confirmed</span>
            </div>
        `).join('');

    const statsMap = {};
    studentsData.forEach(s => {
        statsMap[s.name] = { name: s.name, class: s.class, parent: s.parent, updates: 0, points: 0 };
    });

    prayerSubmissions.forEach(pr => {
        if (!statsMap[pr.student]) return;
        if (pr.status === 'pending_approval' || pr.status === 'confirmed') statsMap[pr.student].updates += 1;
        if (pr.status === 'confirmed') statsMap[pr.student].points += pr.points;
    });

    taskSubmissions.forEach(sub => {
        if (!statsMap[sub.student]) return;
        if (sub.status === 'review_pending' || sub.status === 'confirmed') statsMap[sub.student].updates += 1;
        if (sub.status === 'confirmed') statsMap[sub.student].points += sub.points;
    });

    const rankedList = Object.values(statsMap).sort((a, b) => b.points - a.points);

    let bestParentText = "ഇതുവരെ അപ്‌ഡേറ്റുകൾ ഒന്നും വന്നിട്ടില്ല";
    let maxUpd = 0;
    rankedList.forEach(st => {
        if (st.updates > maxUpd) {
            maxUpd = st.updates;
            bestParentText = `${st.parent} (${st.name}) — ${maxUpd} അപ്‌ഡേറ്റുകൾ`;
        }
    });
    document.getElementById('best-parent-name').textContent = bestParentText;

    const first = rankedList[0] || { name: "-", points: 0 };
    const second = rankedList[1] || { name: "-", points: 0 };
    const third = rankedList[2] || { name: "-", points: 0 };

    document.getElementById('podium-container').innerHTML = `
        <div class="podium-col second-col">
            <div class="avatar-wrap">
                <div class="avatar-circle">${getInitials(second.name)}</div>
                <span class="rank-tag tag-silver">2</span>
            </div>
            <div class="podium-name">${second.name}</div>
            <div class="podium-pts">${second.points} pts</div>
            <div class="podium-step step-silver">2nd</div>
        </div>
        <div class="podium-col first-col">
            <div class="avatar-wrap">
                <div class="avatar-circle">${getInitials(first.name)}</div>
                <span class="rank-tag tag-gold">👑</span>
            </div>
            <div class="podium-name">${first.name}</div>
            <div class="podium-pts">${first.points} pts</div>
            <div class="podium-step step-gold">1st</div>
        </div>
        <div class="podium-col third-col">
            <div class="avatar-wrap">
                <div class="avatar-circle">${getInitials(third.name)}</div>
                <span class="rank-tag tag-bronze">3</span>
            </div>
            <div class="podium-name">${third.name}</div>
            <div class="podium-pts">${third.points} pts</div>
            <div class="podium-step step-bronze">3rd</div>
        </div>
    `;

    document.getElementById('all-rankings-list').innerHTML = rankedList.map((st, idx) => {
        const pos = idx + 1;
        let medalOrNum = pos;
        if (pos === 1) medalOrNum = "👑";
        else if (pos === 2) medalOrNum = "🥈";
        else if (pos === 3) medalOrNum = "🥉";

        return `
            <div class="rank-row">
                <div class="rank-left">
                    <span class="rank-pos">${medalOrNum}</span>
                    <div class="small-avatar">${getInitials(st.name)}</div>
                    <div class="student-meta">
                        <strong>${st.name}</strong>
                        <small>${st.class}</small>
                    </div>
                </div>
                <div class="rank-score">${st.points} pts</div>
            </div>
        `;
    }).join('');
}