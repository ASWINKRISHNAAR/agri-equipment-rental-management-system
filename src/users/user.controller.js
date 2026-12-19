export function createUserController(service) {
  return {
    create: async (req, res) => {
      const user = await service.createStaff(req.body, req.auth.id);
      res.status(201).json({ user });
    },
    list: async (req, res) => {
      const users = await service.listUsers(req.query);
      res.json({ users });
    },
  };
}