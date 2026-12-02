from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from typing import List
from datetime import datetime

from app.core.database import get_db
from app.auth.dependencies import get_current_user
from app.core.models.user import User
# Moved other imports inside functions to avoid circular dependencies
from app.shared.schemas.conversation_schemas import (
    ConversationCreate,
    ConversationResponse,
    ConversationListItem,
    MessageCreate,
    MessageResponse,
    GroupConversationInfo,
    UnreadCountResponse
)
from app.engagement.models.conversation import Conversation, ConversationParticipant, Message, ConversationType
from app.center.models.group_students import GroupStudent


router = APIRouter(prefix="/messaging", tags=["Messaging"])


# ============================================
# HELPER FUNCTIONS
# ============================================

def get_or_create_private_conversation(db: Session, user1_id: int, user2_id: int) -> Conversation:
    """Find or create a private conversation between two users"""
    
    # Check if conversation already exists
    existing = db.query(Conversation).join(ConversationParticipant).filter(
        Conversation.type == ConversationType.PRIVATE,
        ConversationParticipant.user_id.in_([user1_id, user2_id])
    ).group_by(Conversation.id).having(
        func.count(ConversationParticipant.id) == 2
    ).first()
    
    if existing:
        # Verify both users are participants
        participant_ids = [p.user_id for p in existing.participants]
        if user1_id in participant_ids and user2_id in participant_ids:
            return existing
    
    # Create new conversation
    conversation = Conversation(type=ConversationType.PRIVATE)
    db.add(conversation)
    db.flush()
    
    # Add participants
    participant1 = ConversationParticipant(conversation_id=conversation.id, user_id=user1_id)
    participant2 = ConversationParticipant(conversation_id=conversation.id, user_id=user2_id)
    
    db.add(participant1)
    db.add(participant2)
    db.commit()
    db.refresh(conversation)
    
    return conversation


def create_group_conversation(db: Session, group_id: int) -> Conversation:
    """Create a conversation for a group and add all members"""
    
    # Local imports to avoid circular dependency
    from app.center.models.group import Group
    from app.center.models.group_students import GroupStudent

    # Get group
    group = db.query(Group).filter(Group.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    
    # Create conversation
    conversation = Conversation(
        type=ConversationType.GROUP,
        group_id=group_id
    )
    db.add(conversation)
    db.flush()
    
    # Add teacher as participant
    teacher_participant = ConversationParticipant(
        conversation_id=conversation.id,
        user_id=group.teacher_id
    )
    db.add(teacher_participant)
    
    # Add all active students as participants
    students = db.query(GroupStudent).filter(
        GroupStudent.group_id == group_id,
        GroupStudent.is_active
    ).all()
    
    for enrollment in students:
        student_participant = ConversationParticipant(
            conversation_id=conversation.id,
            user_id=enrollment.student_id
        )
        db.add(student_participant)
    
    # ✅ INSTITUTION ISOLATION: Only add super_admins from the SAME institution as the group
    # Do NOT add all system-wide super_admins — that leaks cross-institution data
    if group.institution_id:
        institution_admins = db.query(User).filter(
            User.role == "super_admin",
            User.institution_id == group.institution_id
        ).all()
        for admin in institution_admins:
            # Avoid duplicate if teacher is also admin
            already_added = db.query(ConversationParticipant).filter(
                ConversationParticipant.conversation_id == conversation.id,
                ConversationParticipant.user_id == admin.id
            ).first()
            if not already_added:
                admin_participant = ConversationParticipant(
                    conversation_id=conversation.id,
                    user_id=admin.id
                )
                db.add(admin_participant)
    
    db.commit()
    db.refresh(conversation)
    
    return conversation


def get_unread_count(db: Session, conversation_id: int, user_id: int) -> int:
    """Get count of unread messages for a user in a conversation"""
    
    # Get user's last_read_at time
    participant = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == user_id
    ).first()
    
    if not participant:
        return 0
    
    # Count messages after last_read_at
    query = db.query(Message).filter(
        Message.conversation_id == conversation_id,
        Message.sender_id != user_id,  # Don't count own messages
        ~Message.is_deleted
    )
    
    if participant.last_read_at:
        query = query.filter(Message.created_at > participant.last_read_at)
    
    return query.count()


def _role_of(user: User) -> str:
    return getattr(user.role, "value", user.role)


def get_contacts(db: Session, current_user: User) -> dict:
    """
    People the current user can start a private chat with, mapped to the
    groups/classes that connect them: {user_id: set of labels}.

    - student: the teachers of their groups and of their school class
    - teacher: the students of their groups and of the classes they teach
    - admin roles: everyone active in their institution
    """
    from app.center.models.group import Group
    from app.center.models.enrollment import Enrollment
    from app.school.models.school_class import SchoolClass
    from app.school.models.timetable import Timetable
    from app.security.permissions import is_teacher, is_admin_or_higher

    links: dict = {}

    def add(user_id, label):
        if user_id and user_id != current_user.id:
            links.setdefault(user_id, set()).add(label)

    if _role_of(current_user) == "student":
        groups = db.query(Group).join(GroupStudent, GroupStudent.group_id == Group.id).filter(
            GroupStudent.student_id == current_user.id, GroupStudent.is_active
        ).all()
        for g in groups:
            add(g.teacher_id, g.name)

        classes = db.query(SchoolClass).join(Enrollment, Enrollment.school_class_id == SchoolClass.id).filter(
            Enrollment.student_id == current_user.id, Enrollment.status == "active"
        ).all()
        for c in classes:
            add(c.homeroom_teacher_id, c.name)
            for (teacher_id,) in db.query(Timetable.teacher_id).filter(Timetable.school_class_id == c.id).distinct():
                add(teacher_id, c.name)

    elif is_teacher(current_user):
        groups = db.query(Group).filter(Group.teacher_id == current_user.id).all()
        for g in groups:
            for (student_id,) in db.query(GroupStudent.student_id).filter(
                GroupStudent.group_id == g.id, GroupStudent.is_active
            ):
                add(student_id, g.name)

        class_ids = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.homeroom_teacher_id == current_user.id)}
        for c in db.query(SchoolClass).join(Timetable, Timetable.school_class_id == SchoolClass.id).filter(
            Timetable.teacher_id == current_user.id
        ):
            class_ids[c.id] = c.name
        if class_ids:
            for student_id, class_id in db.query(Enrollment.student_id, Enrollment.school_class_id).filter(
                Enrollment.school_class_id.in_(class_ids.keys()), Enrollment.status == "active"
            ):
                add(student_id, class_ids[class_id])

    elif _role_of(current_user) == "parent":
        # A parent can write to their children's teachers and to the institution's admins
        from app.core.models.parent_student import ParentStudent
        child_ids = [sid for (sid,) in db.query(ParentStudent.student_id).filter(ParentStudent.parent_id == current_user.id)]
        if child_ids:
            for g in db.query(Group).join(GroupStudent, GroupStudent.group_id == Group.id).filter(
                GroupStudent.student_id.in_(child_ids), GroupStudent.is_active
            ):
                add(g.teacher_id, g.name)
        if current_user.institution_id:
            for u in db.query(User).filter(User.institution_id == current_user.institution_id, User.is_active):
                if is_admin_or_higher(u):
                    add(u.id, "")

    elif is_admin_or_higher(current_user) and current_user.institution_id:
        for (user_id,) in db.query(User.id).filter(
            User.institution_id == current_user.institution_id, User.is_active
        ):
            add(user_id, "")

    return links


# ============================================
# CONVERSATION ENDPOINTS
# ============================================

@router.get("/unread-count", response_model=UnreadCountResponse)
def get_global_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get the total number of unread messages across all conversations for the current user.
    """
    # Optimized single query to count unread messages across all conversations
    total_unread = db.query(func.count(Message.id))\
        .join(ConversationParticipant, ConversationParticipant.conversation_id == Message.conversation_id)\
        .filter(
            ConversationParticipant.user_id == current_user.id,
            Message.sender_id != current_user.id,
            ~Message.is_deleted,
            or_(
                ConversationParticipant.last_read_at.is_(None),
                Message.created_at > ConversationParticipant.last_read_at
            )
        ).scalar() or 0
        
    return UnreadCountResponse(unread_count=total_unread)


@router.get("/conversations", response_model=List[ConversationListItem])
def get_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Get all conversations for the current user.
    Auto-syncs group chats (creates them if missing and adds user).
    """
    # --- AUTO-SYNC START ---
    # Local imports
    from app.center.models.group import Group
    from app.center.models.group_students import GroupStudent
    from app.security.permissions import is_teacher, is_admin_or_higher

    # Find all groups user belongs to (scoped to their institution)
    user_group_ids = []

    if current_user.role == "student":
        # Students: find groups they are actively enrolled in
        enrollments = db.query(GroupStudent).filter(
            GroupStudent.student_id == current_user.id,
            GroupStudent.is_active
        ).all()
        user_group_ids = [e.group_id for e in enrollments]

    elif is_teacher(current_user):
        # Teachers: find groups they teach, scoped to their institution
        teacher_q = db.query(Group).filter(Group.teacher_id == current_user.id)
        if current_user.institution_id:
            teacher_q = teacher_q.filter(Group.institution_id == current_user.institution_id)
        user_group_ids = [g.id for g in teacher_q.all()]

    elif is_admin_or_higher(current_user):
        # Admins/super_admins: find all groups in their institution
        # ✅ ISOLATION: Filter by institution_id, not teacher_id
        if current_user.institution_id:
            admin_groups = db.query(Group).filter(
                Group.institution_id == current_user.institution_id
            ).all()
            user_group_ids = [g.id for g in admin_groups]
        # Platform-level super_admin (no institution_id) gets no auto-sync groups
        # to avoid being added to every institution's chats

    # Ensure conversation exists for each group
    for gid in user_group_ids:
        # Check if conversation exists
        conv = db.query(Conversation).filter(
            Conversation.type == ConversationType.GROUP,
            Conversation.group_id == gid
        ).first()

        if not conv:
            # Create full group conversation (adds all members)
            try:
                create_group_conversation(db, gid)
            except Exception as e:
                print(f"Auto-sync failed for group {gid}: {e}")
        else:
            # Ensure current user is participant
            is_part = db.query(ConversationParticipant).filter(
                ConversationParticipant.conversation_id == conv.id,
                ConversationParticipant.user_id == current_user.id
            ).first()
            if not is_part:
                db.add(ConversationParticipant(conversation_id=conv.id, user_id=current_user.id))
                db.commit()
    # --- AUTO-SYNC END ---

    
    # Get all conversations where user is a participant
    conversations = db.query(Conversation).join(ConversationParticipant).filter(
        ConversationParticipant.user_id == current_user.id
    ).order_by(Conversation.updated_at.desc()).all()
    
    result = []
    
    for conv in conversations:
        # Get last message
        last_message = db.query(Message).filter(
            Message.conversation_id == conv.id,
            ~Message.is_deleted
        ).order_by(Message.created_at.desc()).first()
        
        # Get unread count
        unread = get_unread_count(db, conv.id, current_user.id)
        
        if conv.type == ConversationType.GROUP:
            # Group conversation
            group = conv.group
            display_name = f"{group.name} ({group.subject_name})" if group.subject_name else group.name
            participant_count = len(conv.participants)
            
            item = ConversationListItem(
                id=conv.id,
                type=conv.type,
                display_name=display_name,
                group_id=group.id,
                participant_count=participant_count,
                last_message=last_message.content if last_message else None,
                last_message_time=last_message.created_at if last_message else conv.created_at,
                last_message_sender=f"{last_message.sender.first_name} {last_message.sender.last_name}" if last_message else None,
                unread_count=unread
            )
        else:
            # Private conversation - find the other participant
            other_participant = next(
                (p for p in conv.participants if p.user_id != current_user.id),
                None
            )
            
            if other_participant:
                other_user = other_participant.user
                
                if other_user:
                    display_name = f"{other_user.first_name or ''} {other_user.last_name or ''}".strip() or f"#{other_user.id}"
                else:
                    display_name = "Deleted User"
                
                item = ConversationListItem(
                    id=conv.id,
                    type=conv.type,
                    display_name=display_name,
                    display_avatar=other_user.avatar if other_user else None,
                    other_user_id=other_participant.user_id,
                    other_user_role=_role_of(other_user) if other_user else None,
                    participant_count=2,
                    last_message=last_message.content if last_message else None,
                    last_message_time=last_message.created_at if last_message else conv.created_at,
                    last_message_sender=f"{last_message.sender.first_name} {last_message.sender.last_name}" if last_message and last_message.sender else ("System" if last_message else None),
                    unread_count=unread
                )
            else:
                continue
        
        result.append(item)
    
    return result


@router.get("/contacts")
def list_contacts(
    q: str = "",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """People the current user can message: a student's teachers, a teacher's students."""
    links = get_contacts(db, current_user)
    if not links:
        return []
    query = db.query(User).filter(User.id.in_(links.keys()), User.is_active)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(User.first_name.ilike(like), User.last_name.ilike(like)))
    users = query.order_by(User.first_name, User.last_name).limit(200).all()
    return [
        {
            "id": u.id,
            "name": f"{u.first_name or ''} {u.last_name or ''}".strip() or f"#{u.id}",
            "role": _role_of(u),
            "avatar": u.avatar,
            "groups": sorted(label for label in links[u.id] if label),
        }
        for u in users
    ]


@router.post("/conversations/private", response_model=ConversationResponse)
def create_private_conversation(
    data: ConversationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Create or get existing private conversation with another user"""
    
    # Verify other user exists
    other_user = db.query(User).filter(User.id == data.participant_id).first()
    if not other_user:
        raise HTTPException(status_code=404, detail="User not found")

    # ✅ STRICT INSTITUTION ISOLATION
    # Platform-level super admins (no institution) can chat with anyone.
    # Everyone else must be in the same institution.
    if current_user.role != "super_admin" or current_user.institution_id:
        # If either party has an institution, they must match
        my_inst = current_user.institution_id
        their_inst = other_user.institution_id
        their_role = other_user.role

        # Allow chatting with platform-level super_admin (institution_id=None)
        is_platform_admin = (their_role == "super_admin" and not their_inst)

        if not is_platform_admin:
            if my_inst != their_inst:
                raise HTTPException(
                    status_code=403,
                    detail="Cannot start a conversation with users from a different institution"
                )
    
    # Students may only open private chats with their own teachers
    if _role_of(current_user) == "student" and data.participant_id not in get_contacts(db, current_user):
        raise HTTPException(status_code=403, detail="Students can only message their teachers")

    # Can't create conversation with self
    if data.participant_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot create conversation with yourself")
    
    # Get or create conversation
    conversation = get_or_create_private_conversation(db, current_user.id, data.participant_id)
    
    # Build response
    unread = get_unread_count(db, conversation.id, current_user.id)
    
    return ConversationResponse(
        id=conversation.id,
        type=conversation.type,
        participants=[],
        unread_count=unread,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at
    )


@router.get("/conversations/{conversation_id}", response_model=ConversationResponse)
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Get details of a specific conversation"""
    
    # Verify user is participant
    is_participant = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id
    ).first()
    
    if not is_participant:
        raise HTTPException(status_code=403, detail="Not a participant of this conversation")
    
    conversation = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")
    
    # Get last message
    last_message = db.query(Message).filter(
        Message.conversation_id == conversation_id,
        ~Message.is_deleted
    ).order_by(Message.created_at.desc()).first()
    
    # Get unread count
    unread = get_unread_count(db, conversation_id, current_user.id)
    
    # Build response
    group_info = None
    if conversation.type == ConversationType.GROUP and conversation.group:
        group = conversation.group
        student_count = db.query(GroupStudent).filter(
            GroupStudent.group_id == group.id,
            GroupStudent.is_active
        ).count()
        
        group_info = GroupConversationInfo(
            group_id=group.id,
            group_name=group.name,
            subject_name=group.subject_name,
            teacher_name=group.teacher_name,
            student_count=student_count
        )
    
    return ConversationResponse(
        id=conversation.id,
        type=conversation.type,
        group_id=conversation.group_id,
        group_info=group_info,
        participants=[],
        last_message=last_message.content if last_message else None,
        last_message_time=last_message.created_at if last_message else None,
        last_message_sender=f"{last_message.sender.first_name} {last_message.sender.last_name}" if last_message else None,
        unread_count=unread,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at
    )


# ============================================
# MESSAGE ENDPOINTS
# ============================================

@router.get("/conversations/{conversation_id}/messages", response_model=List[MessageResponse])
def get_messages(
    conversation_id: int,
    limit: int = 50,
    before_id: int = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Get messages from a conversation (with pagination)"""
    
    # Verify user is participant
    is_participant = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id
    ).first()
    
    if not is_participant:
        raise HTTPException(status_code=403, detail="Not a participant of this conversation")
    
    # Build query
    query = db.query(Message).filter(
        Message.conversation_id == conversation_id,
        ~Message.is_deleted
    )
    
    if before_id:
        query = query.filter(Message.id < before_id)
    
    messages = query.order_by(Message.created_at.desc()).limit(limit).all()
    messages.reverse()  # Return in chronological order
    
    # Attach sender info
    for msg in messages:
        msg.sender_name = f"{msg.sender.first_name} {msg.sender.last_name}"
        msg.sender_role = msg.sender.role
    
    # Update last_read_at
    is_participant.last_read_at = datetime.utcnow()
    db.commit()
    
    return messages


@router.post("/conversations/{conversation_id}/messages", response_model=MessageResponse)
def send_message(
    conversation_id: int,
    data: MessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Send a message in a conversation"""
    
    # Verify user is participant
    is_participant = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id
    ).first()
    
    if not is_participant:
        raise HTTPException(status_code=403, detail="Not a participant of this conversation")
    
    # Create message
    message = Message(
        conversation_id=conversation_id,
        sender_id=current_user.id,
        content=data.content
    )
    
    db.add(message)
    
    # Update conversation's updated_at
    conversation = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    conversation.updated_at = datetime.utcnow()
    
    # Update sender's last_read_at
    is_participant.last_read_at = datetime.utcnow()
    
    db.commit()
    db.refresh(message)
    
    # Attach sender info
    message.sender_name = f"{current_user.first_name} {current_user.last_name}"
    message.sender_role = current_user.role
    
    return message


# ============================================
# GROUP CHAT MANAGEMENT
# ============================================

@router.post("/groups/{group_id}/conversation", response_model=ConversationResponse)
def create_group_chat(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Create a group conversation for a group (Admin/Teacher only)"""
    
    # Verify user is admin or teacher of the group
    from app.center.models.group import Group
    group = db.query(Group).filter(Group.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    
    from app.security.permissions import is_admin_or_higher
    is_group_admin = is_admin_or_higher(current_user) and current_user.institution_id == group.institution_id
    if not is_group_admin and group.teacher_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only admin or group teacher can create group chat")
    
    # Check if conversation already exists
    existing = db.query(Conversation).filter(
        Conversation.type == ConversationType.GROUP,
        Conversation.group_id == group_id
    ).first()
    
    if existing:
        raise HTTPException(status_code=400, detail="Group chat already exists")
    
    # Create conversation
    conversation = create_group_conversation(db, group_id)
    
    return ConversationResponse(
        id=conversation.id,
        type=conversation.type,
        group_id=conversation.group_id,
        participants=[],
        unread_count=0,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at
    )
