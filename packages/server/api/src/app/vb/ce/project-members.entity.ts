import { ProjectRole } from '@activepieces/core-utils'
import { Project, ProjectMember, User } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const ProjectRoleEntity = new EntitySchema<ProjectRole>({
    name: 'project_role',
    columns: {
        ...BaseColumnSchemaPart,
        name: { type: String, nullable: false },
        permissions: { type: String, array: true, nullable: false },
        platformId: { ...ApIdSchema, nullable: true },
        type: { type: String, nullable: false },
    },
    indices: [
        { name: 'idx_project_role_platform_id', columns: ['platformId'] },
    ],
})

export const ProjectMemberEntity = new EntitySchema<ProjectMemberSchema>({
    name: 'project_member',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        projectRoleId: { ...ApIdSchema, nullable: false },
    },
    indices: [
        { name: 'idx_project_member_project_id_user_id', columns: ['projectId', 'userId'], unique: true },
        { name: 'idx_project_member_user_id', columns: ['userId'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_project_member_project_id' },
        },
        user: {
            type: 'many-to-one',
            target: 'user',
            onDelete: 'CASCADE',
            joinColumn: { name: 'userId', foreignKeyConstraintName: 'fk_project_member_user_id' },
        },
        projectRole: {
            type: 'many-to-one',
            target: 'project_role',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectRoleId', foreignKeyConstraintName: 'fk_project_member_project_role_id' },
        },
    },
})

type ProjectMemberSchema = ProjectMember & {
    project: Project
    user: User
    projectRole: ProjectRole
}
