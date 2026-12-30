import { apId, isNil } from '@activepieces/core-utils'
import { AttributionParams } from '@activepieces/shared'
import { repoFactory } from '../../core/db/repo-factory'
import { VbSignUpSourceEntity } from './sign-up-source.entity'

const sourceRepo = repoFactory(VbSignUpSourceEntity)

export const signUpSource = {
    async save({ userId, attribution }: SaveParams): Promise<void> {
        const source = attribution?.utm_source
        if (isNil(source)) {
            return
        }
        await sourceRepo().createQueryBuilder()
            .insert()
            .values({ id: apId(), userId, source, page: attribution?.utm_content ?? null })
            .orIgnore()
            .execute()
    },
}

type SaveParams = {
    userId: string
    attribution: AttributionParams | undefined
}
