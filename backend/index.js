import express from "express";
import bodyParser  from "body-parser";
import cors from "cors"
import dotenv from "dotenv"
import employeeRoute from "./routes/employee.js"
import mcpRoute from "./routes/mcp.js"

dotenv.config();

const app = express();
const PORT = 3000;



const corsOptions = {
    origin: "*"
}

app.use(cors(corsOptions));
app.use(bodyParser.json());

app.get("/", (req, res) => {
    res.send("Hello World!");
});

app.use("/employee", employeeRoute);
app.use("/mcp", mcpRoute);

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
}); 
