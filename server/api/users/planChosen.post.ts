import { UserModel } from '../../models/User'
import { PlanModel } from '../../models/Plan'
import { checkUser } from '../../utils/auth'
import { requireId } from '../../utils/validate'

// Fix (§10): this endpoint had NO authentication at all in the Nuxt 2 app -
// anyone who knew/guessed an email could silently overwrite their chosen plan.
export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) ?? {}
  const email = await checkUser(event, body.userID)

  const planChosen = requireId(body.planChosen, 'Plan')
  if (!(await PlanModel.exists({ _id: planChosen }))) {
    throw createError({ statusCode: 404, statusMessage: 'Plan not found' })
  }
  await UserModel.updateOne({ email }, { planChosen })

  setResponseStatus(event, 201)
  return { planChosen }
})
